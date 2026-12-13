import assert from "node:assert/strict";
import { test } from "node:test";
import { mapRestaurantRow } from "./restaurantMapper.ts";
import {
  formatReviewSummary,
  getRestaurantDescription,
  getRestaurantImage,
} from "./restaurantPresentation.ts";

const restaurantId = "11111111-1111-4111-8111-111111111111";
const timestamp = "2026-01-01T00:00:00.000Z";

function restaurantRow(overrides = {}) {
  return {
    id: restaurantId,
    name: "Harbor Cafe",
    description: "   ",
    address: "12 Harbor Road",
    latitude: 7.19,
    longitude: 125.45,
    cuisines: ["coffee_shop"],
    phone: null,
    email: null,
    website: null,
    status: "active",
    timezone: "Asia/Manila",
    verification_status: "verified",
    price_status: "unknown",
    price_min_amount: null,
    price_max_amount: null,
    price_currency: "PHP",
    price_source: "unknown",
    last_verified_at: null,
    created_at: timestamp,
    updated_at: timestamp,
    ...overrides,
  };
}

function mapRestaurant({
  restaurant = restaurantRow(),
  operatingHours = [],
  rating = null,
  reviewCount = "0",
  dataProvenance = [],
} = {}) {
  return mapRestaurantRow({
    restaurant,
    categories: [],
    operatingHours,
    reviewAggregate: {
      restaurant_id: restaurant.id,
      rating,
      review_count: reviewCount,
    },
    dataProvenance,
    now: new Date("2026-01-05T00:00:00.000Z"),
  });
}

test("blank database descriptions normalize to unavailable", () => {
  const restaurant = mapRestaurant();
  assert.equal(restaurant.description, null);
  assert.equal(getRestaurantDescription(restaurant), null);
});

test("database schedules map to a display string without inventing days", () => {
  const restaurant = mapRestaurant({
    operatingHours: [{
      id: "22222222-2222-4222-8222-222222222222",
      restaurant_id: restaurantId,
      day_of_week: 1,
      opens_at: "09:00:00",
      closes_at: "17:30:00",
      is_closed: false,
      created_at: timestamp,
      updated_at: timestamp,
    }, {
      id: "33333333-3333-4333-8333-333333333333",
      restaurant_id: restaurantId,
      day_of_week: 2,
      opens_at: null,
      closes_at: null,
      is_closed: true,
      created_at: timestamp,
      updated_at: timestamp,
    }],
  });

  assert.equal(
    restaurant.openingHours,
    "Mon: 09:00-17:30; Tue: closed (Asia/Manila)",
  );
});

test("overnight and equal-time schedules use the stored opening-hours semantics", () => {
  const restaurant = mapRestaurant({
    operatingHours: [{
      id: "22222222-2222-4222-8222-222222222222",
      restaurant_id: restaurantId,
      day_of_week: 1,
      opens_at: "22:00:00",
      closes_at: "02:00:00",
      is_closed: false,
      created_at: timestamp,
      updated_at: timestamp,
    }, {
      id: "33333333-3333-4333-8333-333333333333",
      restaurant_id: restaurantId,
      day_of_week: 2,
      opens_at: "00:00:00",
      closes_at: "00:00:00",
      is_closed: false,
      created_at: timestamp,
      updated_at: timestamp,
    }],
  });

  assert.equal(
    restaurant.openingHours,
    "Mon: 22:00-02:00 (next day); Tue: 24 hours (Asia/Manila)",
  );
});

test("restaurants with no published reviews have no rating, not a zero-star rating", () => {
  const restaurant = mapRestaurant();
  assert.equal(restaurant.rating, null);
  assert.equal(restaurant.reviewCount, 0);
  assert.equal(formatReviewSummary(restaurant), "0 reviews");
});

test("database provenance reaches the presentation model without internal notes", () => {
  const restaurant = mapRestaurant({
    dataProvenance: [{
      id: "44444444-4444-4444-8444-444444444444",
      restaurant_id: restaurantId,
      field_name: "description",
      source_type: "official_website",
      source_name: "Restaurant website",
      source_url: "https://cafe.example/about",
      source_reference: null,
      observed_at: timestamp,
      verified_at: timestamp,
      notes: "Internal moderation note.",
      created_at: timestamp,
    }],
  });

  assert.equal(restaurant.dataProvenance.length, 1);
  assert.equal(restaurant.dataProvenance[0].sourceName, "Restaurant website");
  assert.equal("notes" in restaurant.dataProvenance[0], false);
});

test("restaurant image presentation prefers the primary photo and falls back to image URL", () => {
  const restaurant = mapRestaurant({
    restaurant: restaurantRow(),
  });
  const fallback = getRestaurantImage({
    ...restaurant,
    imageUrl: "https://images.example/osm.jpg",
    photos: [],
  });
  const photo = getRestaurantImage({
    ...restaurant,
    imageUrl: "https://images.example/fallback.jpg",
    photos: [{
      id: "55555555-5555-4555-8555-555555555555",
      restaurantId,
      url: "https://images.example/primary.jpg",
      altText: "Cafe exterior",
      attribution: "Restaurant",
      isPrimary: true,
      createdAt: timestamp,
    }],
  });

  assert.equal(fallback.url, "https://images.example/osm.jpg");
  assert.equal(photo.url, "https://images.example/primary.jpg");
  assert.equal(photo.attribution, "Restaurant");
});
