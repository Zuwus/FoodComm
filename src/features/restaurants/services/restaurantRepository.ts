import {
  developmentMenus,
  developmentRestaurants,
} from "../data/fixtures.ts";
import type {
  Coordinates,
  Menu,
  PriceInformation,
  Restaurant,
  RestaurantPresentationInput,
  RestaurantDataAttribution,
  RestaurantSourceReference,
  RestaurantSearchResult,
} from "../types";
import {
  defaultRestaurantPageSize,
  maxRestaurantOffset,
} from "../../../lib/database/restaurantPagination.ts";
import {
  matchesRestaurantBudget,
  type RestaurantBudget,
} from "./restaurantPriceFilter.ts";
import { toRestaurantPresentation } from "./restaurantPresentation.ts";

export type RestaurantSortField =
  | "rating"
  | "price"
  | "distance"
  | "reviewCount";

export interface RestaurantSearchFilters {
  cuisines?: readonly string[];
  categoryIds?: readonly string[];
  budget?: RestaurantBudget;
  center?: Coordinates;
  maxDistanceKm?: number;
  sort?: {
    by: RestaurantSortField;
    direction?: "asc" | "desc";
  };
}

export interface RestaurantRepository {
  getRestaurants(
    filters?: RestaurantSearchFilters,
  ): Promise<RestaurantSearchResult[]>;
  searchRestaurants(
    query: string,
    filters?: RestaurantSearchFilters,
  ): Promise<RestaurantSearchResult[]>;
  getRestaurantById(id: string): Promise<Restaurant | null>;
  getMenusForRestaurant(restaurantId: string): Promise<Menu[]>;
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase();
}

function distanceBetween(
  first: Coordinates,
  second: Coordinates,
): number {
  const earthRadiusKm = 6371;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDifference = toRadians(
    second.latitude - first.latitude,
  );
  const longitudeDifference = toRadians(
    second.longitude - first.longitude,
  );
  const firstLatitude = toRadians(first.latitude);
  const secondLatitude = toRadians(second.latitude);

  const haversine =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(firstLatitude) *
      Math.cos(secondLatitude) *
      Math.sin(longitudeDifference / 2) ** 2;

  const boundedHaversine = Math.min(1, Math.max(0, haversine));
  return 2 * earthRadiusKm * Math.asin(Math.sqrt(boundedHaversine));
}

function getPriceAmount(price: PriceInformation): number | null {
  return price.status === "unknown" ? null : price.minAmount;
}

function validateFilters(filters: RestaurantSearchFilters): void {
  const { budget, maxDistanceKm, center } = filters;

  if (
    center &&
    (
      !Number.isFinite(center.latitude) ||
      center.latitude < -90 ||
      center.latitude > 90 ||
      !Number.isFinite(center.longitude) ||
      center.longitude < -180 ||
      center.longitude > 180
    )
  ) {
    throw new RangeError("Center coordinates must be valid latitude/longitude.");
  }

  const invalidMinimum =
    budget?.minimum !== undefined &&
    (!Number.isFinite(budget.minimum) || budget.minimum < 0);
  const invalidMaximum =
    budget?.maximum !== undefined &&
    (!Number.isFinite(budget.maximum) || budget.maximum < 0);

  if (invalidMinimum || invalidMaximum) {
    throw new RangeError("Budget values must be finite and non-negative.");
  }

  if (
    budget?.minimum !== undefined &&
    budget.maximum !== undefined &&
    budget.minimum > budget.maximum
  ) {
    throw new RangeError("Minimum budget cannot exceed maximum budget.");
  }

  if (
    budget !== undefined &&
    (typeof budget.currency !== "string" ||
      !/^[a-z]{3}$/i.test(budget.currency.trim()))
  ) {
    throw new RangeError("Budget currency must be a three-letter code.");
  }

  if (
    maxDistanceKm !== undefined &&
    (!Number.isFinite(maxDistanceKm) || maxDistanceKm < 0)
  ) {
    throw new RangeError("Maximum distance must be finite and non-negative.");
  }

  if (maxDistanceKm !== undefined && center === undefined) {
    throw new Error("A center coordinate is required to filter by distance.");
  }
}

function matchesSearch(
  restaurant: RestaurantPresentationInput,
  query: string,
): boolean {
  const searchText = normalizeText([
    restaurant.name ?? "",
    restaurant.description ?? "",
    restaurant.address ?? "",
    ...restaurant.cuisines,
    ...restaurant.categories.map((category) => category.name),
  ].join(" "));

  return query
    .split(/\s+/)
    .every((word) => searchText.includes(normalizeText(word)));
}

function matchesFilters(
  restaurant: RestaurantPresentationInput,
  filters: RestaurantSearchFilters,
  distanceKm: number | null,
): boolean {
  const requestedCuisines = filters.cuisines?.map(normalizeText);
  if (
    requestedCuisines?.length &&
    !restaurant.cuisines.some((cuisine) =>
      requestedCuisines.includes(normalizeText(cuisine))
    )
  ) {
    return false;
  }

  if (
    filters.categoryIds?.length &&
    !restaurant.categories.some((category) =>
      filters.categoryIds?.includes(category.id)
    )
  ) {
    return false;
  }

  const { minimum, maximum } = filters.budget ?? {};
  if (minimum !== undefined || maximum !== undefined) {
    if (!matchesRestaurantBudget(restaurant.priceInformation, filters.budget)) {
      return false;
    }
  }

  if (
    filters.maxDistanceKm !== undefined &&
    (distanceKm === null || distanceKm > filters.maxDistanceKm)
  ) {
    return false;
  }

  return true;
}

function sortResults(
  results: RestaurantSearchResult[],
  filters: RestaurantSearchFilters,
): RestaurantSearchResult[] {
  const sort = filters.sort;
  if (!sort) return results;

  const direction = sort.direction ??
    (sort.by === "rating" || sort.by === "reviewCount" ? "desc" : "asc");
  const multiplier = direction === "asc" ? 1 : -1;

  return results.sort((first, second) => {
    const firstValue = getSortValue(first, sort.by);
    const secondValue = getSortValue(second, sort.by);

    if (firstValue === null) return secondValue === null ? 0 : 1;
    if (secondValue === null) return -1;

    const difference = (firstValue - secondValue) * multiplier;
    return difference ||
      (first.name ?? "").localeCompare(second.name ?? "");
  });
}

function getSortValue(
  restaurant: RestaurantSearchResult,
  field: RestaurantSortField,
): number | null {
  switch (field) {
    case "rating":
      return restaurant.rating;
    case "price":
      return getPriceAmount(restaurant.priceInformation);
    case "distance":
      return restaurant.distanceKm;
    case "reviewCount":
      return restaurant.reviewCount;
  }
}

export function queryRestaurantCollection(
  restaurants: readonly RestaurantPresentationInput[],
  filters: RestaurantSearchFilters = {},
  query = "",
): RestaurantSearchResult[] {
  validateFilters(filters);
  const normalizedQuery = query.trim();

  const results = restaurants
    .filter((restaurant) =>
      !normalizedQuery || matchesSearch(restaurant, normalizedQuery)
    )
    .map((restaurant): RestaurantSearchResult => {
      const distanceKm = filters.center
        ? distanceBetween(filters.center, restaurant.coordinates)
        : null;

      return {
        ...toRestaurantPresentation(restaurant),
        distanceKm,
      };
    })
    .filter((restaurant) =>
      matchesFilters(restaurant, filters, restaurant.distanceKm)
    );

  return sortResults(results, filters);
}

export class DevelopmentRestaurantRepository implements RestaurantRepository {
  private readonly restaurants: readonly RestaurantPresentationInput[];
  private readonly menus: readonly Menu[];

  constructor(
    restaurants: readonly RestaurantPresentationInput[] = developmentRestaurants,
    menus: readonly Menu[] = developmentMenus,
  ) {
    this.restaurants = restaurants;
    this.menus = menus;
  }

  async getRestaurants(
    filters: RestaurantSearchFilters = {},
  ): Promise<RestaurantSearchResult[]> {
    return this.queryRestaurants(undefined, filters);
  }

  async searchRestaurants(
    query: string,
    filters: RestaurantSearchFilters = {},
  ): Promise<RestaurantSearchResult[]> {
    const normalizedQuery = query.trim();
    return this.queryRestaurants(
      normalizedQuery ? normalizedQuery : undefined,
      filters,
    );
  }

  async getRestaurantById(id: string): Promise<Restaurant | null> {
    const restaurant = this.restaurants.find((item) => item.id === id);
    return restaurant ? toRestaurantPresentation(restaurant) : null;
  }

  async getMenusForRestaurant(restaurantId: string): Promise<Menu[]> {
    return this.menus.filter(
      (menu) =>
        menu.restaurantId === restaurantId &&
        menu.status === "published",
    );
  }

  private queryRestaurants(
    query: string | undefined,
    filters: RestaurantSearchFilters,
  ): RestaurantSearchResult[] {
    return queryRestaurantCollection(this.restaurants, filters, query);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isPriceInformation(value: unknown): value is PriceInformation {
  if (!isRecord(value)) return false;
  if (
    value.status !== "unknown" &&
    value.status !== "estimate" &&
    value.status !== "verified"
  ) {
    return false;
  }

  if (value.status === "unknown") {
    return value.minAmount === null &&
      value.maxAmount === null &&
      value.source === "unknown" &&
      value.lastVerifiedAt === null &&
      isNullableString(value.currency);
  }

  return typeof value.minAmount === "number" &&
    Number.isFinite(value.minAmount) &&
    typeof value.maxAmount === "number" &&
    Number.isFinite(value.maxAmount) &&
    value.minAmount <= value.maxAmount &&
    typeof value.currency === "string" &&
    typeof value.source === "string" &&
    isNullableString(value.lastVerifiedAt);
}

function isRestaurantCategory(value: unknown): boolean {
  return isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.slug === "string";
}

function isRestaurantDataAttribution(
  value: unknown,
): value is RestaurantDataAttribution {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" &&
    typeof value.restaurantId === "string" &&
    typeof value.fieldName === "string" &&
    (value.sourceType === "restaurant_owner" ||
      value.sourceType === "official_website" ||
      value.sourceType === "public_directory" ||
      value.sourceType === "government_record" ||
      value.sourceType === "community_report" ||
      value.sourceType === "other") &&
    typeof value.sourceName === "string" &&
    isNullableString(value.sourceUrl) &&
    isNullableString(value.sourceReference) &&
    typeof value.observedAt === "string" &&
    isNullableString(value.verifiedAt) &&
    typeof value.createdAt === "string";
}

function isDatabaseRestaurant(
  value: unknown,
): value is RestaurantPresentationInput {
  if (!isRecord(value) || !isRecord(value.coordinates)) return false;
  if (!isRecord(value.contactInformation) || !isRecord(value.source)) {
    return false;
  }

  return typeof value.id === "string" &&
    (value.name === null || typeof value.name === "string") &&
    isNullableString(value.description) &&
    isNullableString(value.address) &&
    typeof value.coordinates.latitude === "number" &&
    Number.isFinite(value.coordinates.latitude) &&
    typeof value.coordinates.longitude === "number" &&
    Number.isFinite(value.coordinates.longitude) &&
    Array.isArray(value.cuisines) &&
    value.cuisines.every((cuisine) => typeof cuisine === "string") &&
    Array.isArray(value.categories) &&
    value.categories.every(isRestaurantCategory) &&
    isNullableString(value.contactInformation.phone) &&
    isNullableString(value.contactInformation.email) &&
    isNullableString(value.contactInformation.website) &&
    (value.status === "active" ||
      value.status === "inactive" ||
      value.status === "temporarily_closed" ||
      value.status === "unknown") &&
    isNullableString(value.timezone) &&
    (value.operatingStatus === "open" ||
      value.operatingStatus === "closed" ||
      value.operatingStatus === "unknown") &&
    (value.verificationStatus === "unverified" ||
      value.verificationStatus === "pending" ||
      value.verificationStatus === "verified" ||
      value.verificationStatus === "rejected") &&
    isPriceInformation(value.priceInformation) &&
    value.source.kind === "database" &&
    (value.dataProvenance === undefined ||
      (Array.isArray(value.dataProvenance) &&
        value.dataProvenance.every(isRestaurantDataAttribution))) &&
    (value.rating === null ||
      (typeof value.rating === "number" && Number.isFinite(value.rating))) &&
    (value.reviewCount === null ||
      (typeof value.reviewCount === "number" &&
        Number.isSafeInteger(value.reviewCount) &&
        value.reviewCount >= 0)) &&
    (value.createdAt === null || typeof value.createdAt === "string") &&
    (value.updatedAt === null || typeof value.updatedAt === "string");
}

function parseDatabaseRestaurantPage(value: unknown): {
  restaurants: RestaurantPresentationInput[];
  hasMore: boolean;
} {
  if (
    !isRecord(value) ||
    !Array.isArray(value.restaurants) ||
    typeof value.hasMore !== "boolean" ||
    !value.restaurants.every(isDatabaseRestaurant)
  ) {
    throw new TypeError("The restaurant service returned an invalid response.");
  }

  return { restaurants: value.restaurants, hasMore: value.hasMore };
}

export class ApiRestaurantRepository implements RestaurantRepository {
  private readonly fetcher: typeof fetch;
  private readonly fallback: DevelopmentRestaurantRepository;

  constructor(
    fetcher: typeof fetch = globalThis.fetch,
    fallback: DevelopmentRestaurantRepository =
      new DevelopmentRestaurantRepository(),
  ) {
    this.fetcher = fetcher;
    this.fallback = fallback;
  }

  async getRestaurants(
    filters: RestaurantSearchFilters = {},
  ): Promise<RestaurantSearchResult[]> {
    return queryRestaurantCollection(
      await this.fetchDatabaseRestaurants(),
      filters,
    );
  }

  async searchRestaurants(
    query: string,
    filters: RestaurantSearchFilters = {},
  ): Promise<RestaurantSearchResult[]> {
    const restaurants = await this.fetchDatabaseRestaurants();
    return restaurants.length === 0
      ? this.fallback.searchRestaurants(query, filters)
      : queryRestaurantCollection(restaurants, filters, query);
  }

  async getRestaurantById(id: string): Promise<Restaurant | null> {
    const restaurants = await this.fetchDatabaseRestaurants();
    if (restaurants.length === 0) return this.fallback.getRestaurantById(id);

    const restaurant = restaurants.find((item) => item.id === id);
    return restaurant ? toRestaurantPresentation(restaurant) : null;
  }

  getMenusForRestaurant(restaurantId: string): Promise<Menu[]> {
    return this.fallback.getMenusForRestaurant(restaurantId);
  }

  private async fetchDatabaseRestaurants(): Promise<
    RestaurantPresentationInput[]
  > {
    const restaurants: RestaurantPresentationInput[] = [];
    let offset = 0;

    while (true) {
      const params = new URLSearchParams({
        limit: String(defaultRestaurantPageSize),
        offset: String(offset),
      });
      const response = await this.fetcher.call(
        globalThis,
        `/api/restaurants?${params}`,
      );
      if (!response.ok) {
        throw new Error(
          `Restaurant records request failed (${response.status}).`,
        );
      }

      const page = parseDatabaseRestaurantPage(await response.json());
      if (page.hasMore && page.restaurants.length === 0) {
        throw new TypeError(
          "The restaurant service returned an empty page with more results.",
        );
      }

      restaurants.push(...page.restaurants);
      if (!page.hasMore) {
        return [
          ...new Map(restaurants.map((item) => [item.id, item])).values(),
        ];
      }

      offset += page.restaurants.length;
      if (offset > maxRestaurantOffset) {
        throw new RangeError(
          "The restaurant service exceeded the supported page range.",
        );
      }
    }
  }
}

function normalizeRestaurantName(name: string | null): string | null {
  if (!name) return null;
  const normalized = normalizeText(name)
    .replace(/[\p{P}\p{S}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return normalized || null;
}

function normalizeRestaurantAddress(address: string | null): string | null {
  if (!address) return null;
  const normalized = normalizeText(address)
    .replace(/[\p{P}\p{S}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return normalized || null;
}

function getOpenStreetMapReferences(
  restaurant: RestaurantPresentationInput,
): readonly RestaurantSourceReference[] {
  return restaurant.source.kind === "openstreetmap"
    ? restaurant.source.sourceReferences
    : [];
}

function findCrossSourceDuplicate(
  restaurants: readonly RestaurantPresentationInput[],
  candidate: RestaurantPresentationInput,
): number | null {
  const candidateName = normalizeRestaurantName(candidate.name);
  if (!candidateName) return null;

  const matches = restaurants.flatMap((restaurant, index) => {
    const restaurantAddress = normalizeRestaurantAddress(restaurant.address);
    const candidateAddress = normalizeRestaurantAddress(candidate.address);
    if (
      restaurant.source.kind === candidate.source.kind ||
      normalizeRestaurantName(restaurant.name) !== candidateName ||
      (restaurantAddress !== null &&
        candidateAddress !== null &&
        restaurantAddress !== candidateAddress) ||
      distanceBetween(restaurant.coordinates, candidate.coordinates) > 0.02
    ) {
      return [];
    }
    return [index];
  });

  return matches.length === 1 ? matches[0] : null;
}

function attachOpenStreetMapReferences(
  restaurant: RestaurantPresentationInput,
  references: readonly RestaurantSourceReference[],
): RestaurantPresentationInput {
  if (restaurant.source.kind !== "database") return restaurant;

  const uniqueReferences = new Map<string, RestaurantSourceReference>();
  for (const reference of [
    ...(restaurant.source.openStreetMapReferences ?? []),
    ...references,
  ]) {
    uniqueReferences.set(
      `${reference.osmType}/${reference.osmId}`,
      reference,
    );
  }

  return {
    ...restaurant,
    source: {
      ...restaurant.source,
      openStreetMapReferences: [...uniqueReferences.values()],
    },
  };
}

export function combineRestaurantSources(
  databaseRestaurants: readonly RestaurantPresentationInput[],
  openStreetMapRestaurants: readonly RestaurantPresentationInput[],
  fixtureRestaurants: readonly RestaurantPresentationInput[],
): RestaurantPresentationInput[] {
  const combined = [
    ...(databaseRestaurants.length > 0
      ? databaseRestaurants
      : fixtureRestaurants),
  ];

  for (const osmRestaurant of openStreetMapRestaurants) {
    const duplicateIndex = findCrossSourceDuplicate(combined, osmRestaurant);
    if (duplicateIndex === null) {
      combined.push(osmRestaurant);
      continue;
    }

    const existing = combined[duplicateIndex];
    if (existing.source.kind === "database") {
      combined[duplicateIndex] = attachOpenStreetMapReferences(
        existing,
        getOpenStreetMapReferences(osmRestaurant),
      );
    } else if (existing.source.kind === "fixture") {
      combined[duplicateIndex] = osmRestaurant;
    }
  }

  return combined;
}

export async function loadRestaurantsWithFallback(
  primary: Pick<RestaurantRepository, "getRestaurants">,
  fallback: Pick<RestaurantRepository, "getRestaurants">,
): Promise<{
  results: RestaurantSearchResult[];
  error: unknown | null;
  warning: string | null;
}> {
  try {
    const results = await primary.getRestaurants();
    return results.length > 0
      ? { results, error: null, warning: null }
      : {
        results: await fallback.getRestaurants(),
        error: null,
        warning: null,
      };
  } catch (error) {
    return {
      results: await fallback.getRestaurants(),
      error,
      warning: "Restaurant records are unavailable; showing demo listings.",
    };
  }
}

export const developmentRestaurantRepository =
  new DevelopmentRestaurantRepository();
export const restaurantRepository: RestaurantRepository =
  new ApiRestaurantRepository();
