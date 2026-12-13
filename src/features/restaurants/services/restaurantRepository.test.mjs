import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApiRestaurantRepository,
  combineRestaurantSources,
  DevelopmentRestaurantRepository,
  loadRestaurantsWithFallback,
  queryRestaurantCollection,
} from "./restaurantRepository.ts";
import { getRestaurantBudgetStatus } from "./restaurantPriceFilter.ts";

function databaseRestaurant(overrides = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Harbor Cafe",
    description: null,
    address: null,
    coordinates: { latitude: 7.19, longitude: 125.45 },
    cuisines: [],
    categories: [],
    contactInformation: { phone: null, email: null, website: null },
    status: "active",
    timezone: null,
    operatingStatus: "unknown",
    verificationStatus: "unverified",
    priceInformation: {
      status: "unknown",
      minAmount: null,
      maxAmount: null,
      currency: "PHP",
      source: "unknown",
      lastVerifiedAt: null,
    },
    source: { kind: "database" },
    rating: null,
    reviewCount: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function osmRestaurant({
  id,
  name = "Harbor Cafe",
  latitude = 7.19,
  longitude = 125.45,
  address = null,
}) {
  const sourceReference = {
    osmId: id,
    osmType: "node",
    url: `https://www.openstreetmap.org/node/${id}`,
  };

  return {
    ...databaseRestaurant({
      id: `osm:node:${id}`,
      name,
      address,
      coordinates: { latitude, longitude },
      source: {
        kind: "openstreetmap",
        osmId: id,
        osmType: "node",
        url: sourceReference.url,
        sourceReferences: [sourceReference],
        attribution: "© OpenStreetMap contributors",
        license: "Open Database License (ODbL)",
        copyrightUrl: "https://www.openstreetmap.org/copyright",
      },
    }),
  };
}

function fixtureRestaurant(overrides = {}) {
  return {
    ...databaseRestaurant({
      id: "demo-harbor-cafe",
      source: { kind: "fixture" },
      ...overrides,
    }),
  };
}

function response(restaurants, hasMore = false) {
  return new Response(JSON.stringify({ restaurants, hasMore }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

test("the API repository retrieves every page of database records", async () => {
  const calls = [];
  const firstPage = Array.from({ length: 200 }, (_, index) =>
    databaseRestaurant({
      id: `11111111-1111-4111-8111-${String(index).padStart(12, "0")}`,
    })
  );
  const repository = new ApiRestaurantRepository(async (url) => {
    calls.push(url);
    return calls.length === 1
      ? response(firstPage, true)
      : response([databaseRestaurant({
        id: "99999999-9999-4999-8999-999999999999",
      })]);
  });

  const results = await repository.getRestaurants();
  assert.equal(results.length, 201);
  assert.equal(calls.length, 2);
  assert.match(calls[0], /limit=200&offset=0/);
  assert.match(calls[1], /limit=200&offset=200/);
  assert.ok(results.every((restaurant) => restaurant.source.kind === "database"));
});

test("the API repository preserves public data provenance without notes", async () => {
  const provenance = {
    id: "22222222-2222-4222-8222-222222222222",
    restaurantId: "11111111-1111-4111-8111-111111111111",
    fieldName: "description",
    sourceType: "official_website",
    sourceName: "Restaurant website",
    sourceUrl: "https://cafe.example/about",
    sourceReference: null,
    observedAt: "2026-01-01T00:00:00.000Z",
    verifiedAt: "2026-01-01T00:00:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  const repository = new ApiRestaurantRepository(
    async () => response([databaseRestaurant({
      dataProvenance: [provenance],
    })]),
  );

  const [restaurant] = await repository.getRestaurants();
  assert.deepEqual(restaurant.dataProvenance, [provenance]);
});

test("the default global fetcher is invoked with its required context", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl;

  globalThis.fetch = function (url) {
    assert.equal(this, globalThis);
    requestedUrl = String(url);
    return Promise.resolve(response([]));
  };

  try {
    const repository = new ApiRestaurantRepository();
    assert.deepEqual(await repository.getRestaurants(), []);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.match(requestedUrl, /^\/api\/restaurants\?limit=200&offset=0$/);
});

test("empty database results use the demo fixture fallback", async () => {
  const fallback = new DevelopmentRestaurantRepository([
    fixtureRestaurant(),
  ]);
  const primary = new ApiRestaurantRepository(
    async () => response([]),
    fallback,
  );
  const result = await loadRestaurantsWithFallback(primary, fallback);

  assert.equal(result.error, null);
  assert.equal(result.warning, null);
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].source.kind, "fixture");
});

test("database failures use fixtures and return a visible warning", async () => {
  const fallback = new DevelopmentRestaurantRepository([
    fixtureRestaurant(),
  ]);
  const primary = new ApiRestaurantRepository(
    async () =>
      new Response(JSON.stringify({
        error: "Restaurant records are currently unavailable.",
      }), { status: 503 }),
    fallback,
  );
  const result = await loadRestaurantsWithFallback(
    primary,
    fallback,
  );

  assert.match(result.error.message, /503/);
  assert.match(result.warning, /showing demo listings/);
  assert.equal(result.results[0].source.kind, "fixture");
});

test("retrying a failed request performs another fetch and clears the warning", async () => {
  const fallback = new DevelopmentRestaurantRepository([
    fixtureRestaurant(),
  ]);
  const calls = [];
  const primary = new ApiRestaurantRepository(async (url) => {
    calls.push(url);
    return calls.length === 1
      ? new Response("{}", { status: 503 })
      : response([databaseRestaurant()]);
  }, fallback);

  const failedResult = await loadRestaurantsWithFallback(primary, fallback);
  const retryResult = await loadRestaurantsWithFallback(primary, fallback);

  assert.equal(calls.length, 2);
  assert.ok(calls.every((url) => url.includes("/api/restaurants?")));
  assert.equal(failedResult.results[0].source.kind, "fixture");
  assert.match(failedResult.warning, /showing demo listings/);
  assert.equal(retryResult.warning, null);
  assert.equal(retryResult.results[0].source.kind, "database");
});

test("database, OSM, and fallback fixture records avoid nearby duplicates", () => {
  const database = databaseRestaurant();
  const nearbyOsm = osmRestaurant({
    id: 7001,
    latitude: 7.19001,
    longitude: 125.45001,
  });
  const distantBranch = osmRestaurant({
    id: 7002,
    latitude: 7.191,
  });
  const fixture = fixtureRestaurant();

  const combined = combineRestaurantSources(
    [database],
    [nearbyOsm, distantBranch],
    [fixture],
  );

  assert.equal(combined.length, 2);
  assert.equal(combined[0].source.kind, "database");
  assert.deepEqual(
    combined[0].source.openStreetMapReferences,
    nearbyOsm.source.sourceReferences,
  );
  assert.equal(combined[1].source.kind, "openstreetmap");
  assert.equal(combined.some((restaurant) => restaurant.source.kind === "fixture"), false);
});

test("OSM replaces a matching fixture but retains a distant same-name branch", () => {
  const fixture = fixtureRestaurant();
  const nearbyOsm = osmRestaurant({ id: 7101 });
  const distantOsm = osmRestaurant({ id: 7102, latitude: 7.2 });

  const combined = combineRestaurantSources(
    [],
    [nearbyOsm, distantOsm],
    [fixture],
  );

  assert.equal(combined.length, 2);
  assert.equal(combined[0].source.kind, "openstreetmap");
  assert.equal(combined[1].source.kind, "openstreetmap");
  assert.notEqual(combined[0].id, combined[1].id);
});

test("nearby same-name branches with conflicting addresses remain separate", () => {
  const database = databaseRestaurant({ address: "North Road" });

  test("unknown prices remain visible with a distinguishable budget status", () => {
    const unknown = databaseRestaurant();
    const results = queryRestaurantCollection([unknown], {
      budget: { maximum: 300, currency: "PHP" },
    });

    assert.equal(results.length, 1);
    assert.equal(
      getRestaurantBudgetStatus(unknown.priceInformation, {
        maximum: 300,
        currency: "PHP",
      }),
      "unknown",
    );
  });

  test("known upper-budget comparisons use range overlap and exclude over-budget prices", () => {
    const affordable = databaseRestaurant({
      id: "11111111-1111-4111-8111-111111111112",
      priceInformation: {
        status: "verified",
        minAmount: 180,
        maxAmount: 300,
        currency: "PHP",
        source: "restaurant_menu",
        lastVerifiedAt: "2026-01-01T00:00:00.000Z",
      },
    });
    const overBudget = databaseRestaurant({
      id: "11111111-1111-4111-8111-111111111113",
      priceInformation: {
        status: "estimate",
        minAmount: 301,
        maxAmount: 500,
        currency: "PHP",
        source: "restaurant_owner",
        lastVerifiedAt: null,
      },
    });
    const results = queryRestaurantCollection([affordable, overBudget], {
      budget: { maximum: 300, currency: "PHP" },
    });

    assert.deepEqual(results.map((restaurant) => restaurant.id), [affordable.id]);
    assert.equal(
      getRestaurantBudgetStatus(overBudget.priceInformation, {
        maximum: 300,
        currency: "PHP",
      }),
      "over-budget",
    );
  });

  test("price ranges crossing the budget are retained and labeled as overlapping", () => {
    const overlapping = databaseRestaurant({
      priceInformation: {
        status: "estimate",
        minAmount: 250,
        maxAmount: 450,
        currency: "PHP",
        source: "restaurant_owner",
        lastVerifiedAt: null,
      },
    });
    const budget = { maximum: 300, currency: "PHP" };

    assert.equal(queryRestaurantCollection([overlapping], { budget }).length, 1);
    assert.equal(
      getRestaurantBudgetStatus(overlapping.priceInformation, budget),
      "range-overlaps-budget",
    );
  });

  test("incompatible currencies remain visible without numerical comparison", () => {
    const foreignCurrency = databaseRestaurant({
      priceInformation: {
        status: "verified",
        minAmount: 10,
        maxAmount: 20,
        currency: "USD",
        source: "restaurant_menu",
        lastVerifiedAt: "2026-01-01T00:00:00.000Z",
      },
    });
    const budget = { maximum: 300, currency: "PHP" };

    assert.equal(queryRestaurantCollection([foreignCurrency], { budget }).length, 1);
    assert.equal(
      getRestaurantBudgetStatus(foreignCurrency.priceInformation, budget),
      "currency-mismatch",
    );
  });

  test("budget filters require a valid three-letter currency code", () => {
    assert.throws(
      () =>
        queryRestaurantCollection([], {
          budget: { maximum: 300, currency: "peso" },
        }),
      /three-letter code/,
    );
  });
  const osm = osmRestaurant({
    id: 7201,
    latitude: 7.19001,
    address: "South Road",
  });

  const combined = combineRestaurantSources([database], [osm], []);

  assert.equal(combined.length, 2);
  assert.equal(combined[0].id, database.id);
  assert.equal(combined[1].id, osm.id);
});
