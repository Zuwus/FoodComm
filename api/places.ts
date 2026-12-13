import type { IncomingMessage, ServerResponse } from "node:http";
import {
  createAsyncSuccessCache,
  type AsyncSuccessCache,
  getBoundingBoxCacheKey,
} from "./_lib/placesCache.ts";

const overpassEndpoints = [
  "https://overpass.openstreetmap.fr/api/interpreter",
  "https://maps.vk.com/osm/tools/overpass/api/interpreter",
] as const;
const overpassTimeoutMs = 2_000;
const overpassRequestBudgetMs = 4_000;
const placesCacheTtlMs = 60_000;
const placesCacheMaxEntries = 100;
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
  sourceReferences: OsmSourceReference[];
  address: string | null;
  addressComponents: AddressComponents;
  name: string | null;
  description: string | null;
  shortDescription: string | null;
  latitude: number;
  longitude: number;
  category: PlaceCategory;
  cuisine: string | null;
  email: string | null;
  imageUrl: string | null;
  website: string | null;
  phone: string | null;
  openingHours: string | null;
}

interface AddressComponents {
  street: string | null;
  houseNumber: string | null;
  suburb: string | null;
  city: string | null;
  postcode: string | null;
}

interface OsmSourceReference {
  osmId: number;
  osmType: OsmType;
  osmUrl: string;
}

interface PlaceCluster {
  place: Place;
  coordinates: Array<{ latitude: number; longitude: number }>;
}

class InvalidBoundsError extends Error {}

type UpstreamFailure = "network" | "http" | "invalid-json" | "incomplete";
type OverpassPayload = Record<string, unknown> & { elements: unknown[] };
const duplicateDistanceMeters = 20;

interface OverpassResult {
  endpoint: string;
  payload: OverpassPayload;
}

interface PlacesResponseBody {
  source: {
    provider: "OpenStreetMap";
    attribution: string;
    license: string;
    copyrightUrl: string;
  };
  places: Place[];
}

interface CachedPlacesResponse {
  body: PlacesResponseBody;
  hostname: string;
  deduplicatedPlaceCount: number;
}

class OverpassRequestError extends Error {
  readonly timedOut: boolean;
  readonly failure: UpstreamFailure;
  readonly providerAttempts: number;

  constructor(
    timedOut: boolean,
    failure: UpstreamFailure,
    providerAttempts: number,
  ) {
    super("All Overpass endpoints failed.");
    this.timedOut = timedOut;
    this.failure = failure;
    this.providerAttempts = providerAttempts;
  }
}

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
  return `[out:json][timeout:3];
nwr["amenity"~"^(restaurant|cafe|fast_food|food_court)$"](${bounds.south},${bounds.west},${bounds.north},${bounds.east});
out center tags;`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOverpassPayload(
  value: unknown,
): value is Record<string, unknown> & { elements: unknown[] } {
  return (
    isRecord(value) &&
    Array.isArray(value.elements) &&
    !(typeof value.remark === "string" && value.remark.trim() !== "")
  );
}

function sanitizeUpstreamError(error: unknown): string {
  if (isTimeout(error)) return "Request timed out.";
  if (error instanceof SyntaxError) return "Response parsing failed.";
  if (error instanceof TypeError) return "Network request failed.";
  return "Upstream request failed.";
}

function logEndpointAttempt(
  endpoint: string,
  details: {
    httpStatus: number | null;
    durationMs: number;
    timedOut: boolean;
    responseParsingFailed: boolean;
    rawElementCount: number | null;
    errorMessage: string | null;
  },
): void {
  console.info("[places] Overpass endpoint attempt", {
    hostname: new URL(endpoint).hostname,
    ...details,
  });
}

async function fetchOverpassPayload(
  bounds: BoundingBox,
): Promise<OverpassResult> {
  const startedAt = performance.now();
  let timedOut = false;
  let failure: UpstreamFailure = "network";
  let providerAttempts = 0;
  const body = new URLSearchParams({
    data: buildOverpassQuery(bounds),
  });

  for (const endpoint of overpassEndpoints) {
    const remainingBudgetMs = overpassRequestBudgetMs -
      (performance.now() - startedAt);
    if (remainingBudgetMs <= 0) {
      timedOut = true;
      break;
    }

    providerAttempts += 1;
    const attemptStartedAt = performance.now();
    const attemptTimeoutMs = Math.min(
      overpassTimeoutMs,
      Math.max(1, Math.floor(remainingBudgetMs)),
    );
    const controller = new AbortController();
    let endpointTimedOut = false;
    const timeoutId = setTimeout(() => {
      endpointTimedOut = true;
      controller.abort();
    }, attemptTimeoutMs);

    try {
      let upstream: Response;
      try {
        upstream = await fetch(endpoint, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "FoodComm/1.0",
          },
          body,
          signal: controller.signal,
        });
      } catch (error) {
        const requestTimedOut = endpointTimedOut || isTimeout(error);
        if (requestTimedOut) timedOut = true;
        failure = "network";
        logEndpointAttempt(endpoint, {
          httpStatus: null,
          durationMs: Math.round(performance.now() - attemptStartedAt),
          timedOut: requestTimedOut,
          responseParsingFailed: false,
          rawElementCount: null,
          errorMessage: sanitizeUpstreamError(error),
        });
        continue;
      }

      if (!upstream.ok) {
        const requestTimedOut =
          upstream.status === 408 || upstream.status === 504;
        if (requestTimedOut) timedOut = true;
        failure = "http";
        logEndpointAttempt(endpoint, {
          httpStatus: upstream.status,
          durationMs: Math.round(performance.now() - attemptStartedAt),
          timedOut: requestTimedOut,
          responseParsingFailed: false,
          rawElementCount: null,
          errorMessage: `Upstream returned HTTP ${upstream.status}.`,
        });
        controller.abort();
        continue;
      }

      let payload: unknown;
      try {
        payload = await upstream.json();
      } catch (error) {
        const requestTimedOut = endpointTimedOut || isTimeout(error);
        if (requestTimedOut) timedOut = true;
        failure = "invalid-json";
        logEndpointAttempt(endpoint, {
          httpStatus: upstream.status,
          durationMs: Math.round(performance.now() - attemptStartedAt),
          timedOut: requestTimedOut,
          responseParsingFailed: true,
          rawElementCount: null,
          errorMessage: sanitizeUpstreamError(error),
        });
        controller.abort();
        continue;
      }

      if (!isOverpassPayload(payload)) {
        failure = "incomplete";
        logEndpointAttempt(endpoint, {
          httpStatus: upstream.status,
          durationMs: Math.round(performance.now() - attemptStartedAt),
          timedOut: false,
          responseParsingFailed: true,
          rawElementCount:
            isRecord(payload) && Array.isArray(payload.elements)
              ? payload.elements.length
              : null,
          errorMessage: "Response did not contain valid Overpass data.",
        });
        continue;
      }

      logEndpointAttempt(endpoint, {
        httpStatus: upstream.status,
        durationMs: Math.round(performance.now() - attemptStartedAt),
        timedOut: false,
        responseParsingFailed: false,
        rawElementCount: payload.elements.length,
        errorMessage: null,
      });
      return { endpoint, payload };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw new OverpassRequestError(timedOut, failure, providerAttempts);
}

function readTag(tags: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = tags[key];
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (
        trimmed !== "" &&
        trimmed.length <= 5000 &&
        !hasControlCharacters(trimmed)
      ) {
        return trimmed;
      }
    }
  }
  return null;
}

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const characterCode = value.charCodeAt(index);
    if (characterCode < 32 || characterCode === 127) return true;
  }
  return false;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(
      /^https?:\/\//i.test(value) ? value : `https://${value}`,
    );
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.hostname !== "" &&
      url.username === "" &&
      url.password === ""
    );
  } catch {
    return false;
  }
}

function readUrlTag(tags: Record<string, unknown>, ...keys: string[]): string | null {
  const value = readTag(tags, ...keys);
  return value !== null && isValidHttpUrl(value) ? value : null;
}

function readEmailTag(
  tags: Record<string, unknown>,
  ...keys: string[]
): string | null {
  const value = readTag(tags, ...keys);
  if (value === null) return null;

  const addresses = value.split(/[;,]/).map((address) => address.trim());
  return addresses.length > 0 &&
      addresses.every((address) =>
        /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(address)
      )
    ? value
    : null;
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

  const addressComponents: AddressComponents = {
    street: readTag(value.tags, "addr:street"),
    houseNumber: readTag(value.tags, "addr:housenumber"),
    suburb: readTag(value.tags, "addr:suburb"),
    city: readTag(value.tags, "addr:city"),
    postcode: readTag(value.tags, "addr:postcode"),
  };
  const componentAddress = [
    addressComponents.houseNumber,
    addressComponents.street,
    addressComponents.suburb,
    addressComponents.city,
    addressComponents.postcode,
  ].filter((component): component is string => component !== null).join(", ");
  const url = `https://www.openstreetmap.org/${value.type}/${value.id}`;

  return {
    osmId: value.id,
    osmType: value.type,
    osmUrl: url,
    sourceReferences: [{
      osmId: value.id,
      osmType: value.type,
      osmUrl: url,
    }],
    address: readTag(value.tags, "addr:full") ?? (componentAddress || null),
    addressComponents,
    name: readTag(value.tags, "name"),
    description: readTag(value.tags, "description"),
    shortDescription: readTag(value.tags, "description:short"),
    latitude,
    longitude,
    category: value.tags.amenity,
    cuisine: readTag(value.tags, "cuisine"),
    email: readEmailTag(value.tags, "email", "contact:email"),
    imageUrl: readUrlTag(value.tags, "image", "contact:image"),
    website: readUrlTag(value.tags, "website", "contact:website"),
    phone: readTag(value.tags, "phone", "contact:phone"),
    openingHours: readTag(value.tags, "opening_hours"),
  };
}

function normalizePlaceName(name: string | null): string | null {
  if (!name) return null;

  const normalized = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

  return normalized || null;
}

function distanceBetweenMeters(
  first: { latitude: number; longitude: number },
  second: { latitude: number; longitude: number },
): number {
  const earthRadiusMeters = 6_371_000;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDifference = toRadians(second.latitude - first.latitude);
  const longitudeDifference = toRadians(second.longitude - first.longitude);
  const firstLatitude = toRadians(first.latitude);
  const secondLatitude = toRadians(second.latitude);
  const haversine =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(firstLatitude) *
      Math.cos(secondLatitude) *
      Math.sin(longitudeDifference / 2) ** 2;

  return 2 * earthRadiusMeters *
    Math.asin(Math.sqrt(Math.min(1, Math.max(0, haversine))));
}

function placeCompleteness(place: Place): number {
  return [
    place.name,
    place.address,
    place.addressComponents.street,
    place.addressComponents.houseNumber,
    place.addressComponents.suburb,
    place.addressComponents.city,
    place.addressComponents.postcode,
    place.description,
    place.shortDescription,
    place.cuisine,
    place.email,
    place.imageUrl,
    place.website,
    place.phone,
    place.openingHours,
  ].filter((value) => value !== null).length;
}

function mergePlaces(first: Place, second: Place): Place {
  const preferred = placeCompleteness(second) > placeCompleteness(first)
    ? second
    : first;
  const additional = preferred === first ? second : first;
  const sourceReferences = new Map<string, OsmSourceReference>();

  for (const reference of [
    ...first.sourceReferences,
    ...second.sourceReferences,
  ]) {
    sourceReferences.set(
      `${reference.osmType}/${reference.osmId}`,
      reference,
    );
  }

  return {
    ...preferred,
    name: preferred.name ?? additional.name,
    address: preferred.address ?? additional.address,
    addressComponents: {
      street: preferred.addressComponents.street ??
        additional.addressComponents.street,
      houseNumber: preferred.addressComponents.houseNumber ??
        additional.addressComponents.houseNumber,
      suburb: preferred.addressComponents.suburb ??
        additional.addressComponents.suburb,
      city: preferred.addressComponents.city ??
        additional.addressComponents.city,
      postcode: preferred.addressComponents.postcode ??
        additional.addressComponents.postcode,
    },
    description: preferred.description ?? additional.description,
    shortDescription: preferred.shortDescription ??
      additional.shortDescription,
    cuisine: preferred.cuisine ?? additional.cuisine,
    email: preferred.email ?? additional.email,
    imageUrl: preferred.imageUrl ?? additional.imageUrl,
    website: preferred.website ?? additional.website,
    phone: preferred.phone ?? additional.phone,
    openingHours: preferred.openingHours ?? additional.openingHours,
    sourceReferences: [...sourceReferences.values()],
  };
}

function deduplicatePlaces(places: Place[]): Place[] {
  const clusters: PlaceCluster[] = [];
  const clustersByNameAndCategory = new Map<string, PlaceCluster[]>();

  for (const place of places) {
    const normalizedName = normalizePlaceName(place.name);
    if (!normalizedName) {
      clusters.push({
        place,
        coordinates: [{ latitude: place.latitude, longitude: place.longitude }],
      });
      continue;
    }

    const key = `${place.category}\u0000${normalizedName}`;
    const matchingClusters = clustersByNameAndCategory.get(key) ?? [];
    const matchingCluster = matchingClusters.find((cluster) =>
      cluster.coordinates.every((coordinates) =>
        distanceBetweenMeters(coordinates, place) <= duplicateDistanceMeters
      )
    );

    if (matchingCluster) {
      matchingCluster.place = mergePlaces(matchingCluster.place, place);
      matchingCluster.coordinates.push({
        latitude: place.latitude,
        longitude: place.longitude,
      });
      continue;
    }

    const cluster: PlaceCluster = {
      place,
      coordinates: [{ latitude: place.latitude, longitude: place.longitude }],
    };
    clusters.push(cluster);
    matchingClusters.push(cluster);
    clustersByNameAndCategory.set(key, matchingClusters);
  }

  return clusters.map(({ place }) => place);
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

const placesResponseCache = createAsyncSuccessCache<CachedPlacesResponse>({
  ttlMs: placesCacheTtlMs,
  maxEntries: placesCacheMaxEntries,
});

export function createPlacesHandler(
  cache: AsyncSuccessCache<CachedPlacesResponse> = placesResponseCache,
) {
  return async function handler(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    const requestStartedAt = performance.now();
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

    const boundsCacheKey = getBoundingBoxCacheKey(bounds);
    try {
      const result = await cache.getOrLoad(boundsCacheKey, async () => {
        const overpassResult = await fetchOverpassPayload(bounds);
        const normalizedPlaces = overpassResult.payload.elements
          .map(normalizePlace)
          .filter((place): place is Place => place !== null);
        const places = deduplicatePlaces(normalizedPlaces);
        const hostname = new URL(overpassResult.endpoint).hostname;
        console.info("[places] Overpass normalization", {
          hostname,
          rawElementCount: overpassResult.payload.elements.length,
          normalizedElementCount: normalizedPlaces.length,
          deduplicatedPlaceCount: places.length,
        });

        return {
          body: {
            source: {
              provider: "OpenStreetMap",
              attribution: "© OpenStreetMap contributors",
              license: "Open Database License (ODbL)",
              copyrightUrl: "https://www.openstreetmap.org/copyright",
            },
            places,
          },
          hostname,
          deduplicatedPlaceCount: places.length,
        };
      });

      console.info("[places] request completed", {
        bounds: boundsCacheKey,
        durationMs: Math.round(performance.now() - requestStartedAt),
        cache: result.cacheHit
          ? "hit"
          : result.deduplicated
          ? "coalesced"
          : "miss",
        hostname: result.value.hostname,
        placeCount: result.value.deduplicatedPlaceCount,
      });
      response.setHeader(
        "Cache-Control",
        "public, max-age=0, s-maxage=60, stale-while-revalidate=30",
      );
      sendJson(response, 200, result.value.body);
    } catch (error) {
      const requestError = error instanceof OverpassRequestError
        ? error
        : new OverpassRequestError(isTimeout(error), "network", 0);
      const statusCode = requestError.timedOut ? 504 : 502;
      const message = requestError.timedOut
        ? "The OpenStreetMap query timed out. Please try again."
        : requestError.failure === "network"
        ? "The OpenStreetMap service could not be reached."
        : requestError.failure === "invalid-json"
        ? "The OpenStreetMap service returned invalid JSON."
        : requestError.failure === "incomplete"
        ? "The OpenStreetMap response was incomplete."
        : "The OpenStreetMap service returned an error.";
      console.warn("[places] request failed", {
        bounds: boundsCacheKey,
        durationMs: Math.round(performance.now() - requestStartedAt),
        statusCode,
        timedOut: requestError.timedOut,
        failure: requestError.failure,
        providerAttempts: requestError.providerAttempts,
      });
      sendJson(response, statusCode, { error: message });
    }
  };
}

export default createPlacesHandler();
