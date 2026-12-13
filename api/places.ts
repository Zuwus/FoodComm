import type { IncomingMessage, ServerResponse } from "node:http";

const overpassEndpoint = "https://overpass-api.de/api/interpreter";
const overpassTimeoutMs = 8_000;
const maxLatitudeSpan = 0.5;
const maxLongitudeSpan = 0.5;
const maxBoundingBoxArea = 0.1;
const categories = new Set(["restaurant", "cafe", "fast_food", "food_court"]);

type OsmType = "node" | "way" | "relation";
type PlaceCategory = "restaurant" | "cafe" | "fast_food" | "food_court";

interface BoundingBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

interface Place {
  osmId: number;
  osmType: OsmType;
  osmUrl: string;
  name: string | null;
  latitude: number;
  longitude: number;
  category: PlaceCategory;
  cuisine: string | null;
  website: string | null;
  phone: string | null;
  openingHours: string | null;
}

class InvalidBoundsError extends Error {}

function parseCoordinate(params: URLSearchParams, name: string): number {
  const raw = params.get(name);
  if (raw === null || raw.trim() === "") {
    throw new InvalidBoundsError(`Missing ${name} coordinate.`);
  }

  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new InvalidBoundsError(`Invalid ${name} coordinate.`);
  }

  return value;
}

function parseBounds(params: URLSearchParams): BoundingBox {
  const bounds = {
    south: parseCoordinate(params, "south"),
    west: parseCoordinate(params, "west"),
    north: parseCoordinate(params, "north"),
    east: parseCoordinate(params, "east"),
  };

  if (
    bounds.south < -90 ||
    bounds.north > 90 ||
    bounds.west < -180 ||
    bounds.east > 180
  ) {
    throw new InvalidBoundsError("Coordinates are outside valid geographic ranges.");
  }
  if (bounds.south >= bounds.north || bounds.west >= bounds.east) {
    throw new InvalidBoundsError("Bounds must have south < north and west < east.");
  }
  if (
    bounds.north - bounds.south > maxLatitudeSpan ||
    bounds.east - bounds.west > maxLongitudeSpan ||
    (bounds.north - bounds.south) * (bounds.east - bounds.west) >
      maxBoundingBoxArea
  ) {
    throw new InvalidBoundsError("Bounding box is too large; zoom in and try again.");
  }

  return bounds;
}

function buildOverpassQuery(bounds: BoundingBox): string {
  return `[out:json][timeout:7];
nwr["amenity"~"^(restaurant|cafe|fast_food|food_court)$"](${bounds.south},${bounds.west},${bounds.north},${bounds.east});
out center tags;`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readTag(tags: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = tags[key];
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
  }
  return null;
}

function isOsmType(value: unknown): value is OsmType {
  return value === "node" || value === "way" || value === "relation";
}

function isPlaceCategory(value: unknown): value is PlaceCategory {
  return typeof value === "string" && categories.has(value);
}

function toCoordinate(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max
    ? value
    : null;
}

function normalizePlace(value: unknown): Place | null {
  if (!isRecord(value) || !isOsmType(value.type)) return null;
  if (typeof value.id !== "number" || !Number.isSafeInteger(value.id) || value.id <= 0) {
    return null;
  }
  if (!isRecord(value.tags) || !isPlaceCategory(value.tags.amenity)) return null;

  const center = isRecord(value.center) ? value.center : value;
  const latitude = toCoordinate(center.lat, -90, 90);
  const longitude = toCoordinate(center.lon, -180, 180);
  if (latitude === null || longitude === null) return null;

  return {
    osmId: value.id,
    osmType: value.type,
    osmUrl: `https://www.openstreetmap.org/${value.type}/${value.id}`,
    name: readTag(value.tags, "name"),
    latitude,
    longitude,
    category: value.tags.amenity,
    cuisine: readTag(value.tags, "cuisine"),
    website: readTag(value.tags, "website", "contact:website"),
    phone: readTag(value.tags, "phone", "contact:phone"),
    openingHours: readTag(value.tags, "opening_hours"),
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

function isTimeout(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    sendJson(response, 405, { error: "Method not allowed." });
    return;
  }

  let bounds: BoundingBox;
  try {
    const requestUrl = new URL(
      request.url ?? "/",
      `http://${request.headers.host ?? "localhost"}`,
    );
    bounds = parseBounds(requestUrl.searchParams);
  } catch (error) {
    if (error instanceof InvalidBoundsError) {
      sendJson(response, 400, { error: error.message });
      return;
    }
    sendJson(response, 400, { error: "Invalid request URL." });
    return;
  }

  let upstream: Response;
  try {
    upstream = await fetch(overpassEndpoint, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "FoodComm/1.0",
      },
      body: new URLSearchParams({ data: buildOverpassQuery(bounds) }),
      signal: AbortSignal.timeout(overpassTimeoutMs),
    });
  } catch (error) {
    sendJson(
      response,
      isTimeout(error) ? 504 : 502,
      {
        error: isTimeout(error)
          ? "The OpenStreetMap query timed out. Please try again."
          : "The OpenStreetMap service could not be reached.",
      },
    );
    return;
  }

  if (!upstream.ok) {
    const timedOut = upstream.status === 408 || upstream.status === 504;
    sendJson(response, timedOut ? 504 : 502, {
      error: timedOut
        ? "The OpenStreetMap query timed out. Please try again."
        : "The OpenStreetMap service returned an error.",
    });
    return;
  }

  let payload: unknown;
  try {
    payload = await upstream.json();
  } catch (error) {
    sendJson(
      response,
      isTimeout(error) ? 504 : 502,
      {
        error: isTimeout(error)
          ? "The OpenStreetMap query timed out. Please try again."
          : "The OpenStreetMap service returned invalid JSON.",
      },
    );
    return;
  }

  if (
    !isRecord(payload) ||
    !Array.isArray(payload.elements) ||
    (typeof payload.remark === "string" && payload.remark.trim() !== "")
  ) {
    sendJson(response, 502, { error: "The OpenStreetMap response was incomplete." });
    return;
  }

  const places = payload.elements
    .map(normalizePlace)
    .filter((place): place is Place => place !== null);

  sendJson(response, 200, {
    source: {
      provider: "OpenStreetMap",
      attribution: "© OpenStreetMap contributors",
      license: "Open Database License (ODbL)",
      copyrightUrl: "https://www.openstreetmap.org/copyright",
    },
    places,
  });
}
