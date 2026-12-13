import type {
  RestaurantPresentationInput,
  RestaurantSourceReference,
} from "../types";

export interface OpenStreetMapViewportState {
  requestKey: string | null;
  status: "idle" | "loading" | "success" | "error";
  currentResults: RestaurantPresentationInput[];
  lastSuccessfulResults: RestaurantPresentationInput[];
  mapResults: RestaurantPresentationInput[];
  error: string | null;
}

export const initialOpenStreetMapViewportState: OpenStreetMapViewportState = {
  requestKey: null,
  status: "idle",
  currentResults: [],
  lastSuccessfulResults: [],
  mapResults: [],
  error: null,
};

function getReferenceKey(reference: RestaurantSourceReference): string {
  return `${reference.osmType}/${reference.osmId}`;
}

function getReferences(
  restaurant: RestaurantPresentationInput,
): readonly RestaurantSourceReference[] {
  return restaurant.source.kind === "openstreetmap"
    ? restaurant.source.sourceReferences
    : [];
}

export function mergeOpenStreetMapPlaces(
  existingPlaces: readonly RestaurantPresentationInput[],
  newPlaces: readonly RestaurantPresentationInput[],
): RestaurantPresentationInput[] {
  const merged = [...existingPlaces];

  for (const place of newPlaces) {
    if (place.source.kind !== "openstreetmap") {
      merged.push(place);
      continue;
    }

    const placeReferenceKeys = new Set(
      getReferences(place).map(getReferenceKey),
    );
    const matchingIndexes = merged.flatMap((existingPlace, index) =>
      getReferences(existingPlace).some((reference) =>
        placeReferenceKeys.has(getReferenceKey(reference))
      )
        ? [index]
        : []
    );

    if (matchingIndexes.length === 0) {
      merged.push(place);
      continue;
    }

    const matchingPlaces = matchingIndexes.map((index) => merged[index]);
    const sourceReferences = new Map<string, RestaurantSourceReference>();
    for (const reference of [
      ...matchingPlaces.flatMap(getReferences),
      ...getReferences(place),
    ]) {
      sourceReferences.set(getReferenceKey(reference), reference);
    }

    const firstMatchingIndex = matchingIndexes[0];
    merged[firstMatchingIndex] = {
      ...matchingPlaces[0],
      ...place,
      source: {
        ...place.source,
        sourceReferences: [...sourceReferences.values()],
      },
    };

    for (const index of matchingIndexes.slice(1).reverse()) {
      merged.splice(index, 1);
    }
  }

  return merged;
}

export function startOpenStreetMapViewportRequest(
  state: OpenStreetMapViewportState,
  requestKey: string,
): OpenStreetMapViewportState {
  return {
    ...state,
    requestKey,
    status: "loading",
    currentResults: [],
    error: null,
  };
}

export function resolveOpenStreetMapViewportRequest(
  state: OpenStreetMapViewportState,
  requestKey: string,
  results: RestaurantPresentationInput[],
  signal: AbortSignal,
): OpenStreetMapViewportState {
  if (signal.aborted || state.requestKey !== requestKey) return state;

  return {
    requestKey,
    status: "success",
    currentResults: results,
    lastSuccessfulResults: results,
    mapResults: mergeOpenStreetMapPlaces(
      state.lastSuccessfulResults,
      results,
    ),
    error: null,
  };
}

export function rejectOpenStreetMapViewportRequest(
  state: OpenStreetMapViewportState,
  requestKey: string,
  error: string,
  signal: AbortSignal,
): OpenStreetMapViewportState {
  if (signal.aborted || state.requestKey !== requestKey) return state;

  return {
    ...state,
    status: "error",
    currentResults: [],
    error,
  };
}

export function resetOpenStreetMapViewportState(): OpenStreetMapViewportState {
  return {
    ...initialOpenStreetMapViewportState,
    currentResults: [],
    lastSuccessfulResults: [],
    mapResults: [],
  };
}
