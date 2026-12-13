import type {
  MenuItem,
  OperatingHours,
  PriceInformation,
  RestaurantDataAttribution,
  Review,
  Restaurant,
  RestaurantCategory,
  RestaurantDataProvenance,
  RestaurantPhoto,
} from "../types";
import type {
  DatabaseNumeric,
  DatabaseTimestamp,
  MenuItemRow,
  OperatingHoursRow,
  RestaurantCategoryRow,
  RestaurantDataProvenanceRow,
  RestaurantPhotoRow,
  RestaurantReviewAggregateRow,
  RestaurantRow,
  ReviewRow,
} from "../types/database";
import {
  calculateRestaurantOperatingStatus,
  deriveRestaurantIcon,
  formatOperatingHours,
} from "./restaurantPresentation.ts";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const decimalPattern = /^\d+(?:\.\d{1,2})?$/;

export function isDatabaseUuid(value: string): boolean {
  return uuidPattern.test(value);
}

function assertUuid(value: string, field: string): void {
  if (!isDatabaseUuid(value)) {
    throw new TypeError(`${field} must be a PostgreSQL UUID.`);
  }
}

function toIsoTimestamp(value: DatabaseTimestamp, field: string): string {
  const timestamp = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(timestamp.getTime())) {
    throw new TypeError(`${field} must be a valid timestamp.`);
  }

  return timestamp.toISOString();
}

function parsePriceAmount(
  value: DatabaseNumeric | null,
  field: string,
): number | null {
  if (value === null) return null;
  if (!decimalPattern.test(value)) {
    throw new TypeError(`${field} must be a non-negative decimal amount.`);
  }

  const amount = Number(value);
  if (!Number.isFinite(amount) || amount > 99_999_999.99) {
    throw new RangeError(`${field} is outside the database price range.`);
  }

  return amount;
}

function mapPriceInformation(row: RestaurantRow | MenuItemRow): PriceInformation {
  const minAmount = parsePriceAmount(row.price_min_amount, "price_min_amount");
  const maxAmount = parsePriceAmount(row.price_max_amount, "price_max_amount");
  const lastVerifiedAt = row.last_verified_at === null
    ? null
    : toIsoTimestamp(row.last_verified_at, "last_verified_at");
  const currency = row.price_currency.trim();

  if (!currency) {
    throw new TypeError("price_currency must not be empty.");
  }

  if (row.price_status === "unknown") {
    if (
      minAmount !== null ||
      maxAmount !== null ||
      row.price_source !== "unknown" ||
      lastVerifiedAt !== null
    ) {
      throw new TypeError("Unknown prices must not contain price details.");
    }

    return {
      status: "unknown",
      minAmount: null,
      maxAmount: null,
      currency,
      source: "unknown",
      lastVerifiedAt: null,
    };
  }

  if (row.price_status === "verified") {
    if (
      minAmount === null ||
      maxAmount === null ||
      minAmount > maxAmount ||
      lastVerifiedAt === null ||
      row.price_source === "development_fixture" ||
      row.price_source === "unknown"
    ) {
      throw new TypeError(
        "Verified prices require a valid range, approved source, and timestamp.",
      );
    }

    return {
      status: "verified",
      minAmount,
      maxAmount,
      currency,
      source: row.price_source,
      lastVerifiedAt,
    };
  }

  if (
    minAmount === null ||
    maxAmount === null ||
    minAmount > maxAmount ||
    row.price_source === "unknown"
  ) {
    throw new TypeError("Price details do not satisfy their verification status.");
  }

  return {
    status: "estimate",
    minAmount,
    maxAmount,
    currency,
    source: row.price_source,
    lastVerifiedAt,
  };
}

function isWeekday(value: number): value is OperatingHours["dayOfWeek"] {
  return Number.isInteger(value) && value >= 0 && value <= 6;
}

function mapOperatingHoursRow(row: OperatingHoursRow): OperatingHours | null {
  if (
    !isWeekday(row.day_of_week) ||
    (row.is_closed && (row.opens_at !== null || row.closes_at !== null)) ||
    (!row.is_closed && (row.opens_at === null || row.closes_at === null))
  ) {
    return null;
  }

  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    dayOfWeek: row.day_of_week,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    isClosed: row.is_closed,
  };
}

function mapReviewAggregate(
  row: RestaurantReviewAggregateRow,
): { rating: number | null; reviewCount: number } {
  if (!/^\d+$/.test(row.review_count)) {
    throw new TypeError("review_count must be a non-negative integer.");
  }

  const reviewCount = Number(row.review_count);
  if (!Number.isSafeInteger(reviewCount)) {
    throw new RangeError("review_count exceeds the supported integer range.");
  }

  if (row.rating === null) {
    if (reviewCount !== 0) {
      throw new TypeError("A non-empty review aggregate must include a rating.");
    }
    return { rating: null, reviewCount };
  }

  const rating = Number(row.rating);
  if (
    !Number.isFinite(rating) ||
    rating < 0 ||
    rating > 5 ||
    Math.abs(rating * 10 - Math.round(rating * 10)) > 1e-8 ||
    reviewCount === 0
  ) {
    throw new TypeError("Review aggregates must match the published-review range.");
  }

  return { rating, reviewCount };
}

function isReviewRating(value: number): value is Review["rating"] {
  return Number.isInteger(value) && value >= 1 && value <= 5;
}

function mapCategory(row: RestaurantCategoryRow): RestaurantCategory {
  assertUuid(row.id, "restaurant_category.id");

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
  };
}

function mapRestaurantPhotoRow(row: RestaurantPhotoRow): RestaurantPhoto {
  assertUuid(row.id, "restaurant_photos.id");
  assertUuid(row.restaurant_id, "restaurant_photos.restaurant_id");
  if (!row.url.trim()) {
    throw new TypeError("restaurant_photos.url must not be empty.");
  }

  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    url: row.url,
    altText: row.alt_text,
    attribution: row.attribution,
    isPrimary: row.is_primary,
    createdAt: toIsoTimestamp(row.created_at, "restaurant_photos.created_at"),
  };
}

export function mapRestaurantRow({
  restaurant,
  categories,
  operatingHours,
  reviewAggregate,
  photos = [],
  dataProvenance = [],
  now,
}: {
  restaurant: RestaurantRow;
  categories: readonly RestaurantCategoryRow[];
  operatingHours: readonly OperatingHoursRow[];
  reviewAggregate: RestaurantReviewAggregateRow;
  photos?: readonly RestaurantPhotoRow[];
  dataProvenance?: readonly RestaurantDataProvenanceRow[];
  now?: Date;
}): Restaurant {
  assertUuid(restaurant.id, "restaurants.id");
  if (reviewAggregate.restaurant_id !== restaurant.id) {
    throw new TypeError("Review aggregate belongs to a different restaurant.");
  }

  const categoryList = categories.map(mapCategory);
  const hoursList = operatingHours.map((row) => {
    assertUuid(row.id, "operating_hours.id");
    if (row.restaurant_id !== restaurant.id) {
      throw new TypeError("Operating hours belong to a different restaurant.");
    }
    return mapOperatingHoursRow(row);
  });
  const hasInvalidHours = hoursList.some((hours) => hours === null);
  const validHours = hoursList.filter(
    (hours): hours is OperatingHours => hours !== null,
  );
  const aggregates = mapReviewAggregate(reviewAggregate);
  const photoList = photos.map(mapRestaurantPhotoRow);
  const provenanceList = dataProvenance.map((row) => {
    if (row.restaurant_id !== restaurant.id) {
      throw new TypeError(
        "Data provenance belongs to a different restaurant.",
      );
    }
    const mapped = mapRestaurantDataProvenanceRow(row);
    const {
      id,
      restaurantId,
      fieldName,
      sourceType,
      sourceName,
      sourceUrl,
      sourceReference,
      observedAt,
      verifiedAt,
      createdAt,
    } = mapped;
    return {
      id,
      restaurantId,
      fieldName,
      sourceType,
      sourceName,
      sourceUrl,
      sourceReference,
      observedAt,
      verifiedAt,
      createdAt,
    } satisfies RestaurantDataAttribution;
  });

  return {
    id: restaurant.id,
    name: restaurant.name,
    description: restaurant.description.trim() || null,
    address: restaurant.address,
    coordinates: {
      latitude: restaurant.latitude,
      longitude: restaurant.longitude,
    },
    cuisines: restaurant.cuisines,
    categories: categoryList,
    contactInformation: {
      phone: restaurant.phone,
      email: restaurant.email,
      website: restaurant.website,
    },
    status: restaurant.status,
    timezone: restaurant.timezone,
    operatingStatus: hasInvalidHours
      ? "unknown"
      : calculateRestaurantOperatingStatus(
        restaurant.status,
        restaurant.timezone,
        validHours,
        now,
      ),
    openingHours: hasInvalidHours
      ? null
      : formatOperatingHours(validHours, restaurant.timezone),
    verificationStatus: restaurant.verification_status,
    priceInformation: mapPriceInformation(restaurant),
    imageUrl: photoList.find((photo) => photo.isPrimary)?.url ??
      photoList[0]?.url ?? null,
    photos: photoList,
    dataProvenance: provenanceList,
    icon: deriveRestaurantIcon({
      categories: categoryList,
      cuisines: restaurant.cuisines,
    }),
    source: { kind: "database" },
    rating: aggregates.rating,
    reviewCount: aggregates.reviewCount,
    createdAt: toIsoTimestamp(restaurant.created_at, "restaurants.created_at"),
    updatedAt: toIsoTimestamp(restaurant.updated_at, "restaurants.updated_at"),
  };
}

export function mapMenuItemRow(row: MenuItemRow): MenuItem {
  assertUuid(row.id, "menu_items.id");
  assertUuid(row.menu_id, "menu_items.menu_id");

  return {
    id: row.id,
    menuId: row.menu_id,
    name: row.name,
    description: row.description,
    price: mapPriceInformation(row),
    category: row.category,
    isAvailable: row.is_available,
    createdAt: toIsoTimestamp(row.created_at, "menu_items.created_at"),
    updatedAt: toIsoTimestamp(row.updated_at, "menu_items.updated_at"),
  };
}

export function mapReviewRow(row: ReviewRow): Review {
  assertUuid(row.id, "reviews.id");
  assertUuid(row.restaurant_id, "reviews.restaurant_id");
  if (!isReviewRating(row.rating)) {
    throw new TypeError("reviews.rating must be an integer from 1 to 5.");
  }

  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    displayName: row.display_name,
    rating: row.rating,
    comment: row.comment,
    status: row.status,
    createdAt: toIsoTimestamp(row.created_at, "reviews.created_at"),
    updatedAt: toIsoTimestamp(row.updated_at, "reviews.updated_at"),
  };
}

export function mapRestaurantDataProvenanceRow(
  row: RestaurantDataProvenanceRow,
): RestaurantDataProvenance {
  assertUuid(row.id, "restaurant_data_provenance.id");
  assertUuid(row.restaurant_id, "restaurant_data_provenance.restaurant_id");

  const observedAt = toIsoTimestamp(row.observed_at, "observed_at");
  const verifiedAt = row.verified_at === null
    ? null
    : toIsoTimestamp(row.verified_at, "verified_at");

  if (
    verifiedAt !== null &&
    Date.parse(verifiedAt) < Date.parse(observedAt)
  ) {
    throw new TypeError("verified_at cannot precede observed_at.");
  }

  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    fieldName: row.field_name,
    sourceType: row.source_type,
    sourceName: row.source_name,
    sourceUrl: row.source_url,
    sourceReference: row.source_reference,
    observedAt,
    verifiedAt,
    notes: row.notes,
    createdAt: toIsoTimestamp(row.created_at, "created_at"),
  };
}
