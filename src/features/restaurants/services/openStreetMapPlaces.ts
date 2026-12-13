import type {
  RestaurantAddressComponents,
  RestaurantCategory,
  RestaurantPresentationInput,
  RestaurantSourceReference,
} from "../types";

export interface PlacesBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

type OsmType = "node" | "way" | "relation";
type OsmCategory = "restaurant" | "cafe" | "fast_food" | "food_court";

interface OpenStreetMapSource {
  provider: "OpenStreetMap";
  attribution: string;
  license: string;
  copyrightUrl: string;
}

interface OpenStreetMapPlace {
  osmId: number;
  osmType: OsmType;
  osmUrl: string;
  sourceReferences: RestaurantSourceReference[];
  address: string | null;
  addressComponents: RestaurantAddressComponents;
  name: string | null;
  description: string | null;
  shortDescription: string | null;
  latitude: number;
  longitude: number;
  category: OsmCategory;
  cuisine: string | null;
  email: string | null;
  imageUrl: string | null;
  website: string | null;
  phone: string | null;
  openingHours: string | null;
}

interface OpenStreetMapResponse {
  source: OpenStreetMapSource;
  places: OpenStreetMapPlace[];
}

const categoryNames: Record<OsmCategory, string> = {
  restaurant: "Restaurant",
  cafe: "Café",
  fast_food: "Fast food",
  food_court: "Food court",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`The OpenStreetMap response has an invalid ${field}.`);
  }
  return value.trim();
}

function readNullableString(value: unknown, field: string): string | null {
  if (value === null) return null;
  if (typeof value !== "string") {
    throw new TypeError(`The OpenStreetMap response has an invalid ${field}.`);
  }
  return value.trim() || null;
}

function readNullableHttpUrl(value: unknown, field: string): string | null {
  const stringValue = readNullableString(value, field);
  if (stringValue === null) return null;

  try {
    const url = new URL(
      /^https?:\/\//i.test(stringValue)
        ? stringValue
        : `https://${stringValue}`,
    );
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      url.hostname === "" ||
      url.username !== "" ||
      url.password !== ""
    ) {
      throw new TypeError(`${field} must be an HTTP(S) URL.`);
    }
  } catch {
    throw new TypeError(`${field} must be an HTTP(S) URL.`);
  }

  return stringValue;
}

function isOsmType(value: unknown): value is OsmType {
  return value === "node" || value === "way" || value === "relation";
}

function isOsmCategory(value: unknown): value is OsmCategory {
  return (
    value === "restaurant" ||
    value === "cafe" ||
    value === "fast_food" ||
    value === "food_court"
  );
}

function parseSourceReference(value: unknown): RestaurantSourceReference {
  if (!isRecord(value)) {
    throw new TypeError(
      "The OpenStreetMap response contains an invalid source reference.",
    );
  }

  const osmId = value.osmId;
  const osmType = value.osmType;
  const url = readString(value.osmUrl, "source reference URL");
  if (
    typeof osmId !== "number" ||
    !Number.isSafeInteger(osmId) ||
    osmId <= 0 ||
    !isOsmType(osmType) ||
    url !== `https://www.openstreetmap.org/${osmType}/${osmId}`
  ) {
    throw new TypeError(
      "The OpenStreetMap response contains an invalid source reference.",
    );
  }

  return { osmId, osmType, url };
}

function parseAddressComponents(value: unknown): RestaurantAddressComponents {
  if (!isRecord(value)) {
    throw new TypeError(
      "The OpenStreetMap response has invalid address components.",
    );
  }

  return {
    street: readNullableString(value.street, "street"),
    houseNumber: readNullableString(value.houseNumber, "house number"),
    suburb: readNullableString(value.suburb, "suburb"),
    city: readNullableString(value.city, "city"),
    postcode: readNullableString(value.postcode, "postcode"),
  };
}

function parsePlace(value: unknown): OpenStreetMapPlace {
  if (!isRecord(value)) {
    throw new TypeError("The OpenStreetMap response contains an invalid place.");
  }

  if (
    typeof value.osmId !== "number" ||
    !Number.isSafeInteger(value.osmId) ||
    value.osmId <= 0 ||
    !isOsmType(value.osmType) ||
    !isOsmCategory(value.category)
  ) {
    throw new TypeError("The OpenStreetMap response contains invalid place identifiers.");
  }

  const osmUrl = readString(value.osmUrl, "place URL");
  const primaryReference = parseSourceReference({
    osmId: value.osmId,
    osmType: value.osmType,
    osmUrl,
  });
  if (
    !Array.isArray(value.sourceReferences) ||
    value.sourceReferences.length === 0
  ) {
    throw new TypeError("The OpenStreetMap response has no source references.");
  }
  const sourceReferences = value.sourceReferences.map(parseSourceReference);
  const sourceReferenceKeys = new Set(
    sourceReferences.map(({ osmType, osmId }) => `${osmType}/${osmId}`),
  );
  if (
    sourceReferenceKeys.size !== sourceReferences.length ||
    !sourceReferences.some((reference) =>
      reference.osmType === primaryReference.osmType &&
      reference.osmId === primaryReference.osmId &&
      reference.url === primaryReference.url
    )
  ) {
    throw new TypeError(
      "The OpenStreetMap response has inconsistent source references.",
    );
  }

  if (
    typeof value.latitude !== "number" ||
    !Number.isFinite(value.latitude) ||
    value.latitude < -90 ||
    value.latitude > 90 ||
    typeof value.longitude !== "number" ||
    !Number.isFinite(value.longitude) ||
    value.longitude < -180 ||
    value.longitude > 180
  ) {
    throw new TypeError("The OpenStreetMap response contains invalid coordinates.");
  }

  return {
    osmId: value.osmId,
    osmType: value.osmType,
    osmUrl,
    sourceReferences,
    address: readNullableString(value.address, "place address"),
    addressComponents: parseAddressComponents(value.addressComponents),
    name: readNullableString(value.name, "place name"),
    description: readNullableString(value.description, "description"),
    shortDescription: readNullableString(
      value.shortDescription,
      "short description",
    ),
    latitude: value.latitude,
    longitude: value.longitude,
    category: value.category,
    cuisine: readNullableString(value.cuisine, "cuisine"),
    email: readNullableString(value.email, "email"),
    imageUrl: readNullableHttpUrl(value.imageUrl, "image URL"),
    website: readNullableHttpUrl(value.website, "website"),
    phone: readNullableString(value.phone, "phone"),
    openingHours: readNullableString(value.openingHours, "opening hours"),
  };
}

function parseResponse(value: unknown): OpenStreetMapResponse {
  if (!isRecord(value) || !isRecord(value.source) || !Array.isArray(value.places)) {
    throw new TypeError("The OpenStreetMap service returned an invalid response.");
  }

  if (value.source.provider !== "OpenStreetMap") {
    throw new TypeError("The places response has an unexpected source.");
  }

  const source: OpenStreetMapSource = {
    provider: "OpenStreetMap",
    attribution: readString(value.source.attribution, "attribution"),
    license: readString(value.source.license, "license"),
    copyrightUrl: readString(value.source.copyrightUrl, "copyright URL"),
  };
  const uniquePlaces = new Map<string, OpenStreetMapPlace>();

  for (const rawPlace of value.places) {
    const place = parsePlace(rawPlace);
    const key = `${place.osmType}/${place.osmId}`;
    uniquePlaces.set(key, place);
  }

  return { source, places: [...uniquePlaces.values()] };
}

function toRestaurantCategory(category: OsmCategory): RestaurantCategory {
  return {
    id: `osm-amenity-${category}`,
    name: categoryNames[category],
    slug: `osm-amenity-${category}`,
  };
}

function toRestaurantPresentationInput(
  place: OpenStreetMapPlace,
  source: OpenStreetMapSource,
): RestaurantPresentationInput {
  return {
    id: `osm:${place.osmType}:${place.osmId}`,
    name: place.name,
    description: place.description,
    shortDescription: place.shortDescription,
    address: place.address,
    addressComponents: place.addressComponents,
    coordinates: {
      latitude: place.latitude,
      longitude: place.longitude,
    },
    cuisines: place.cuisine ? [place.cuisine] : [],
    categories: [toRestaurantCategory(place.category)],
    contactInformation: {
      phone: place.phone,
      email: place.email,
      website: place.website,
    },
    status: "unknown",
    timezone: null,
    operatingStatus: "unknown",
    verificationStatus: "unverified",
    priceInformation: {
      status: "unknown",
      minAmount: null,
      maxAmount: null,
      currency: null,
      source: "unknown",
      lastVerifiedAt: null,
    },
    imageUrl: place.imageUrl,
    source: {
      kind: "openstreetmap",
      osmId: place.osmId,
      osmType: place.osmType,
      url: place.osmUrl,
      sourceReferences: place.sourceReferences,
      attribution: source.attribution,
      license: source.license,
      copyrightUrl: source.copyrightUrl,
    },
    openingHours: place.openingHours,
    rating: null,
    reviewCount: null,
    createdAt: null,
    updatedAt: null,
  };
}

export async function fetchOpenStreetMapPlaces(
  bounds: PlacesBounds,
  signal: AbortSignal,
): Promise<RestaurantPresentationInput[]> {
  const params = new URLSearchParams({
    south: String(bounds.south),
    west: String(bounds.west),
    north: String(bounds.north),
    east: String(bounds.east),
  });
  const response = await fetch(`/api/places?${params}`, { signal });

  if (!response.ok) {
    let errorMessage = `OpenStreetMap places request failed (${response.status}).`;
    try {
      const payload: unknown = await response.json();
      if (isRecord(payload) && typeof payload.error === "string") {
        errorMessage = payload.error;
      }
    } catch {
      // Keep the status-based message when the error body is not JSON.
    }
    throw new Error(errorMessage);
  }

  const payload: unknown = await response.json();
  const parsed = parseResponse(payload);
  return parsed.places.map((place) =>
    toRestaurantPresentationInput(place, parsed.source)
  );
}
