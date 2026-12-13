import {
  developmentMenus,
  developmentRestaurants,
} from "../data/fixtures";
import type {
  Coordinates,
  Menu,
  PriceInformation,
  Restaurant,
  RestaurantPresentationInput,
  RestaurantSearchResult,
} from "../types";
import { toRestaurantPresentation } from "./restaurantPresentation";

export type RestaurantSortField =
  | "rating"
  | "price"
  | "distance"
  | "reviewCount";

export interface RestaurantSearchFilters {
  cuisines?: readonly string[];
  categoryIds?: readonly string[];
  budget?: {
    minimum?: number;
    maximum?: number;
  };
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
    restaurant.name,
    restaurant.description,
    restaurant.address,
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
    if (restaurant.priceInformation.status === "unknown") return false;

    if (
      minimum !== undefined &&
      restaurant.priceInformation.maxAmount < minimum
    ) {
      return false;
    }

    if (
      maximum !== undefined &&
      restaurant.priceInformation.minAmount > maximum
    ) {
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
    return difference || first.name.localeCompare(second.name);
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
    validateFilters(filters);

    const results = this.restaurants
      .filter((restaurant) => !query || matchesSearch(restaurant, query))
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
}

export const restaurantRepository: RestaurantRepository =
  new DevelopmentRestaurantRepository();
