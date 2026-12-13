import type { IncomingMessage, ServerResponse } from "node:http";
import { PostgresRestaurantRepository } from "../src/lib/database/postgresRestaurantRepository.ts";
import {
  defaultRestaurantPageSize,
  maxRestaurantOffset,
  maxRestaurantPageSize,
} from "../src/lib/database/restaurantPagination.ts";
import type { Restaurant } from "../src/features/restaurants/types/index.ts";
import { getRestaurantDatabasePool } from "./_lib/databasePool.ts";

interface RestaurantRepository {
  getRestaurants(options: { limit: number; offset: number }): Promise<Restaurant[]>;
}

class InvalidRestaurantQueryError extends Error {}

function parseIntegerParameter(
  params: URLSearchParams,
  name: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  const values = params.getAll(name);
  if (values.length > 1) {
    throw new InvalidRestaurantQueryError(`${name} must appear only once.`);
  }
  if (values.length === 0) return fallback;

  const raw = values[0];
  if (!/^(?:0|[1-9]\d*)$/.test(raw)) {
    throw new InvalidRestaurantQueryError(`${name} must be a whole number.`);
  }

  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new InvalidRestaurantQueryError(
      `${name} must be from ${minimum} to ${maximum}.`,
    );
  }
  return value;
}

function parsePagination(searchParams: URLSearchParams): {
  limit: number;
  offset: number;
} {
  const allowedParameters = new Set(["limit", "offset"]);
  for (const name of searchParams.keys()) {
    if (!allowedParameters.has(name)) {
      throw new InvalidRestaurantQueryError(
        `Unsupported query parameter: ${name}.`,
      );
    }
  }

  return {
    limit: parseIntegerParameter(
      searchParams,
      "limit",
      defaultRestaurantPageSize,
      1,
      maxRestaurantPageSize,
    ),
    offset: parseIntegerParameter(
      searchParams,
      "offset",
      0,
      0,
      maxRestaurantOffset,
    ),
  };
}

function sendJson(
  response: ServerResponse,
  statusCode: number,
  body: unknown,
): void {
  response.statusCode = statusCode;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.end(JSON.stringify(body));
}

export function createRestaurantsHandler(
  getRepository: () => RestaurantRepository = () =>
    new PostgresRestaurantRepository(getRestaurantDatabasePool()),
) {
  return async function handler(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }

    let pagination: { limit: number; offset: number };
    try {
      const requestUrl = new URL(
        request.url ?? "/",
        `http://${request.headers.host ?? "localhost"}`,
      );
      pagination = parsePagination(requestUrl.searchParams);
    } catch (error) {
      sendJson(
        response,
        400,
        {
          error: error instanceof InvalidRestaurantQueryError
            ? error.message
            : "Invalid request URL.",
        },
      );
      return;
    }

    try {
      const restaurants = await getRepository().getRestaurants(pagination);
      sendJson(response, 200, {
        restaurants,
        limit: pagination.limit,
        offset: pagination.offset,
        hasMore: restaurants.length === pagination.limit,
      });
    } catch {
      console.error(
        "[restaurants] Database query failed; returning service unavailable.",
      );
      sendJson(response, 503, {
        error: "Restaurant records are currently unavailable.",
      });
    }
  };
}

export default createRestaurantsHandler();
