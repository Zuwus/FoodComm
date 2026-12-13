import assert from "node:assert/strict";
import { test } from "node:test";
import { PostgresRestaurantRepository } from "./postgresRestaurantRepository.ts";

const restaurantId = "11111111-1111-4111-8111-111111111111";
const categoryId = "22222222-2222-4222-8222-222222222222";
const hourId = "33333333-3333-4333-8333-333333333333";
const photoId = "44444444-4444-4444-8444-444444444444";
const timestamp = new Date("2026-06-01T10:00:00.000Z");

function databaseRow(overrides = {}) {
  return {
    id: restaurantId,
    name: "Harbor Cafe",
    description: "A local cafe.",
    address: "12 Harbor Road",
    latitude: 7.19,
    longitude: 125.45,
    cuisines: ["coffee_shop"],
    phone: "+63 82 555 0100",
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
    aggregate_rating: "4.7",
    aggregate_review_count: "3",
    categories: [{
      id: categoryId,
      name: "Cafe",
      slug: "cafe",
      description: null,
      created_at: timestamp.toISOString(),
      updated_at: timestamp.toISOString(),
    }],
    operating_hours: [],
    photos: [{
      id: photoId,
      restaurant_id: restaurantId,
      url: "https://images.example/harbor-cafe.jpg",
      alt_text: "Harbor Cafe exterior",
      attribution: "Restaurant",
      is_primary: true,
      created_at: timestamp.toISOString(),
    }],
    data_provenance: [{
      id: "55555555-5555-4555-8555-555555555555",
      restaurant_id: restaurantId,
      field_name: "description",
      source_type: "official_website",
      source_name: "Restaurant website",
      source_url: "https://cafe.example/about",
      source_reference: null,
      observed_at: timestamp.toISOString(),
      verified_at: timestamp.toISOString(),
      notes: null,
      created_at: timestamp.toISOString(),
    }],
    ...overrides,
  };
}

function makeRepository(rows) {
  const calls = [];
  const pool = {
    async query(sql, values) {
      calls.push({ sql, values });
      return { rows };
    },
  };

  return { repository: new PostgresRestaurantRepository(pool), calls };
}

test("database rows map into complete restaurant presentation records", async () => {
  const { repository, calls } = makeRepository([databaseRow()]);
  const [restaurant] = await repository.getRestaurants({
    limit: 50,
    offset: 100,
  });

  assert.equal(restaurant.id, restaurantId);
  assert.equal(restaurant.name, "Harbor Cafe");
  assert.equal(restaurant.source.kind, "database");
  assert.equal(restaurant.categories[0].slug, "cafe");
  assert.equal(restaurant.rating, 4.7);
  assert.equal(restaurant.reviewCount, 3);
  assert.equal(restaurant.imageUrl, "https://images.example/harbor-cafe.jpg");
  assert.equal(restaurant.photos[0].altText, "Harbor Cafe exterior");
  assert.equal(restaurant.contactInformation.phone, "+63 82 555 0100");
  assert.equal(
    restaurant.dataProvenance[0].sourceName,
    "Restaurant website",
  );
  assert.equal(restaurant.createdAt, timestamp.toISOString());
  assert.deepEqual(calls[0].values, [50, 100]);
  assert.match(calls[0].sql, /restaurant_review_aggregates/);
  assert.match(calls[0].sql, /restaurant_category_assignments/);
  assert.match(calls[0].sql, /operating_hours/);
  assert.match(calls[0].sql, /restaurant_photos/);
  assert.match(calls[0].sql, /restaurant_data_provenance/);
  assert.match(calls[0].sql, /status IN \('active', 'temporarily_closed'\)/);
  assert.match(calls[0].sql, /verification_status <> 'rejected'/);
  assert.match(calls[0].sql, /LIMIT \$1 OFFSET \$2/);
});

test("an empty database page returns no records", async () => {
  const { repository } = makeRepository([]);
  assert.deepEqual(
    await repository.getRestaurants({ limit: 200, offset: 0 }),
    [],
  );
});

test("database connection errors are propagated to the API boundary", async () => {
  const failure = new Error("database connection failed");
  const repository = new PostgresRestaurantRepository({
    async query() {
      throw failure;
    },
  });

  await assert.rejects(
    repository.getRestaurants({ limit: 200, offset: 0 }),
    (error) => error === failure,
  );
});
