import assert from "node:assert/strict";
import { test } from "node:test";
import { createAsyncSuccessCache } from "./_lib/placesCache.ts";
import { createPlacesHandler } from "./places.ts";

const requestUrl =
  "/api/places?south=7.17&west=125.44&north=7.21&east=125.48";
const primaryHostname = "overpass.openstreetmap.fr";
const fallbackHostname = "maps.vk.com";

function makeResponse() {
  return {
    statusCode: 0,
    headers: new Map(),
    body: "",
    setHeader(name, value) {
      this.headers.set(name, value);
    },
    end(body) {
      this.body = body;
    },
  };
}

async function invokeHandler(fetchImplementation, {
  url = requestUrl,
  handler = createPlacesHandler(createAsyncSuccessCache({
    ttlMs: 60_000,
    maxEntries: 100,
  })),
} = {}) {
  const originalFetch = globalThis.fetch;
  const originalInfo = console.info;
  const originalWarn = console.warn;
  const diagnostics = [];
  const requestSummaries = [];
  const warnings = [];
  const response = makeResponse();
  globalThis.fetch = fetchImplementation;
  console.info = (...args) => {
    diagnostics.push(args);
    if (args[0] === "[places] request completed") {
      requestSummaries.push(args[1]);
    }
  };
  console.warn = (...args) => warnings.push(args);

  try {
    await handler({
      method: "GET",
      url,
      headers: { host: "localhost" },
    }, response);
  } finally {
    globalThis.fetch = originalFetch;
    console.info = originalInfo;
    console.warn = originalWarn;
  }

  const logs = diagnostics.map(([event, details]) => ({ event, details }));
  const attempts = logs
    .filter(({ event }) => event === "[places] Overpass endpoint attempt")
    .map(({ details }) => details);
  return {
    statusCode: response.statusCode,
    body: JSON.parse(response.body),
    headers: response.headers,
    diagnostics: attempts.map(({ durationMs: _durationMs, ...details }) =>
      details
    ),
    attemptDurations: attempts.map(({ durationMs }) => durationMs),
    normalization: logs.find(({ event }) =>
      event === "[places] Overpass normalization"
    )?.details ?? null,
    requestSummary: requestSummaries.at(-1) ?? null,
    warnings,
  };
}

function overpassResponse(elements) {
  return new Response(JSON.stringify({ elements }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function successfulOverpassResponse() {
  return overpassResponse([]);
}

function restaurantNode(id, name, latitude, longitude, tags = {}) {
  return {
    type: "node",
    id,
    lat: latitude,
    lon: longitude,
    tags: { amenity: "restaurant", name, ...tags },
  };
}

test("primary Overpass succeeds with the valid reported bounds", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const requests = [];
  let requestSignal;
  const result = await invokeHandler(async (input, init) => {
    requests.push({
      url: String(input),
      method: init.method,
      headers: init.headers,
      query: new URLSearchParams(init.body).get("data"),
    });
    requestSignal = init.signal;
    return successfulOverpassResponse();
  });
  t.mock.timers.tick(4_000);

  assert.equal(result.statusCode, 200);
  assert.equal(
    result.headers.get("Cache-Control"),
    "public, max-age=0, s-maxage=60, stale-while-revalidate=30",
  );
  assert.equal(requestSignal.aborted, false);
  assert.equal(requests.length, 1);
  assert.equal(
    requests[0].url,
    "https://overpass.openstreetmap.fr/api/interpreter",
  );
  assert.equal(requests[0].method, "POST");
  assert.equal(
    requests[0].headers["Content-Type"],
    "application/x-www-form-urlencoded",
  );
  assert.equal(requests[0].headers.Accept, "application/json");
  assert.equal(requests[0].headers["User-Agent"], "FoodComm/1.0");
  assert.match(requests[0].query, /\(7\.17,125\.44,7\.21,125\.48\)/);
  assert.match(requests[0].query, /out center tags;/);
  assert.deepEqual(result.diagnostics, [{
    hostname: primaryHostname,
    httpStatus: 200,
    timedOut: false,
    responseParsingFailed: false,
    rawElementCount: 0,
    errorMessage: null,
  }]);
  assert.deepEqual(result.normalization, {
    hostname: primaryHostname,
    rawElementCount: 0,
    normalizedElementCount: 0,
    deduplicatedPlaceCount: 0,
  });
  assert.equal(result.requestSummary.cache, "miss");
  assert.equal(result.requestSummary.placeCount, 0);
  assert.ok(result.attemptDurations.every(Number.isFinite));
});

test("fallback succeeds after the primary provider times out", async () => {
  const requests = [];
  const result = await invokeHandler(async (input, init) => {
    requests.push({
      url: String(input),
      signal: init.signal,
    });
    if (requests.length === 1) {
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener(
          "abort",
          () => reject(init.signal.reason),
          { once: true },
        );
      });
    }

    return successfulOverpassResponse();
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(requests.map(({ url }) => url), [
    "https://overpass.openstreetmap.fr/api/interpreter",
    "https://maps.vk.com/osm/tools/overpass/api/interpreter",
  ]);
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(requests[1].signal.aborted, false);
  assert.equal(result.diagnostics[0].timedOut, true);
  assert.equal(result.diagnostics[1].timedOut, false);
  assert.equal(requests[1].signal.aborted, false);
});

test("both providers timing out returns a bounded 504 response", async () => {
  const requests = [];
  const result = await invokeHandler(async (input, init) => {
    requests.push({
      url: String(input),
      signal: init.signal,
    });
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener(
        "abort",
        () => reject(init.signal.reason),
        { once: true },
      );
    });
  });

  assert.equal(result.statusCode, 504);
  assert.deepEqual(result.body, {
    error: "The OpenStreetMap query timed out. Please try again.",
  });
  assert.equal(requests.length, 2);
  assert.ok(requests.every(({ signal }) => signal.aborted));
  assert.ok(result.diagnostics.every((attempt) => attempt.timedOut));
  assert.equal(result.warnings[0][1].statusCode, 504);
  assert.equal(result.warnings[0][1].providerAttempts, 2);
});

test("fallback succeeds after the primary endpoint returns an error", async () => {
  const requests = [];
  const result = await invokeHandler(async (input, init) => {
    requests.push({
      url: String(input),
      method: init.method,
      headers: init.headers,
      body: new URLSearchParams(init.body).get("data"),
    });
    return requests.length === 1
      ? new Response("upstream unavailable", { status: 502 })
      : successfulOverpassResponse();
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(requests.map((request) => request.url), [
    "https://overpass.openstreetmap.fr/api/interpreter",
    "https://maps.vk.com/osm/tools/overpass/api/interpreter",
  ]);
  for (const request of requests) {
    assert.equal(request.method, "POST");
    assert.equal(
      request.headers["Content-Type"],
      "application/x-www-form-urlencoded",
    );
    assert.equal(request.headers.Accept, "application/json");
    assert.equal(request.headers["User-Agent"], "FoodComm/1.0");
    assert.match(request.body, /\(7\.17,125\.44,7\.21,125\.48\)/);
    assert.match(request.body, /out center tags;/);
  }
  assert.equal(requests[1].body, requests[0].body);
  assert.deepEqual(result.diagnostics.map((attempt) => ({
    hostname: attempt.hostname,
    httpStatus: attempt.httpStatus,
    timedOut: attempt.timedOut,
    responseParsingFailed: attempt.responseParsingFailed,
    rawElementCount: attempt.rawElementCount,
  })), [
    {
      hostname: primaryHostname,
      httpStatus: 502,
      timedOut: false,
      responseParsingFailed: false,
      rawElementCount: null,
    },
    {
      hostname: fallbackHostname,
      httpStatus: 200,
      timedOut: false,
      responseParsingFailed: false,
      rawElementCount: 0,
    },
  ]);
});

test("fallback is attempted when the primary response cannot be parsed", async () => {
  const requests = [];
  const result = await invokeHandler(async (input) => {
    requests.push(String(input));
    return requests.length === 1
      ? new Response("<not-json>", { status: 200 })
      : successfulOverpassResponse();
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(requests, [
    "https://overpass.openstreetmap.fr/api/interpreter",
    "https://maps.vk.com/osm/tools/overpass/api/interpreter",
  ]);
  assert.equal(result.diagnostics[0].httpStatus, 200);
  assert.equal(result.diagnostics[0].responseParsingFailed, true);
  assert.equal(result.diagnostics[0].errorMessage, "Response parsing failed.");
  assert.equal(result.diagnostics[1].responseParsingFailed, false);
});

test("Overpass query covers supported categories and normalizes valid OSM elements", async () => {
  let query = "";
  const result = await invokeHandler(async (_input, init) => {
    query = new URLSearchParams(init.body).get("data");
    return overpassResponse([
      {
        type: "node",
        id: 1001,
        lat: 7.18,
        lon: 125.45,
        tags: { amenity: "restaurant", name: "Sample Restaurant" },
      },
      {
        type: "way",
        id: 1002,
        center: { lat: 7.19, lon: 125.46 },
        tags: { amenity: "cafe", name: "Sample Cafe" },
      },
      {
        type: "node",
        id: 1003,
        lat: 7.2,
        lon: 125.47,
        tags: { amenity: "fast_food", name: "Sample Fast Food" },
      },
      {
        type: "relation",
        id: 1004,
        center: { lat: 7.2, lon: 125.47 },
        tags: { amenity: "food_court", name: "Sample Food Court" },
      },
      {
        type: "node",
        id: 1005,
        lat: "7.18",
        lon: 125.45,
        tags: { amenity: "restaurant", name: "Invalid Coordinates" },
      },
      {
        type: "node",
        id: 1006,
        lat: 7.18,
        lon: 125.45,
        tags: { amenity: "bar", name: "Unsupported Category" },
      },
    ]);
  });

  assert.equal(result.statusCode, 200);
  assert.ok(
    query.includes(
      'nwr["amenity"~"^(restaurant|cafe|fast_food|food_court)$"]',
    ),
  );
  assert.deepEqual(
    result.body.places.map(({ osmId, category }) => ({ osmId, category })),
    [
      { osmId: 1001, category: "restaurant" },
      { osmId: 1002, category: "cafe" },
      { osmId: 1003, category: "fast_food" },
      { osmId: 1004, category: "food_court" },
    ],
  );
  assert.deepEqual(result.diagnostics[0], {
    hostname: primaryHostname,
    httpStatus: 200,
    timedOut: false,
    responseParsingFailed: false,
    rawElementCount: 6,
    errorMessage: null,
  });
  assert.deepEqual(result.normalization, {
    hostname: primaryHostname,
    rawElementCount: 6,
    normalizedElementCount: 4,
    deduplicatedPlaceCount: 4,
  });
});

test("available OSM tags normalize into address and detail fields", async () => {
  const result = await invokeHandler(async () =>
    overpassResponse([
      restaurantNode(1010, "Rizal Cafe", 7.18, 125.45, {
        amenity: "cafe",
        "addr:street": "Rizal Street",
        "addr:housenumber": "12",
        "addr:suburb": "Poblacion",
        "addr:city": "Davao City",
        "addr:postcode": "8000",
        description: "A cafe description from OSM.",
        "description:short": "A shorter OSM description.",
        email: "hello@cafe.example",
        image: "https://images.example/cafe.jpg",
        website: "cafe.example",
        phone: "+63 82 555 0100",
        cuisine: "coffee_shop",
        opening_hours: "Mo-Fr 09:00-17:00; PH off",
      }),
    ])
  );
  const [place] = result.body.places;

  assert.equal(place.address, "12, Rizal Street, Poblacion, Davao City, 8000");
  assert.deepEqual(place.addressComponents, {
    street: "Rizal Street",
    houseNumber: "12",
    suburb: "Poblacion",
    city: "Davao City",
    postcode: "8000",
  });
  assert.equal(place.description, "A cafe description from OSM.");
  assert.equal(place.shortDescription, "A shorter OSM description.");
  assert.equal(place.email, "hello@cafe.example");
  assert.equal(place.imageUrl, "https://images.example/cafe.jpg");
  assert.equal(place.website, "cafe.example");
  assert.equal(place.phone, "+63 82 555 0100");
  assert.equal(place.cuisine, "coffee_shop");
  assert.equal(place.openingHours, "Mo-Fr 09:00-17:00; PH off");
});

test("missing and invalid optional OSM tags remain null", async () => {
  const result = await invokeHandler(async () =>
    overpassResponse([
      restaurantNode(1011, null, 7.18, 125.45, {
        website: "javascript:alert(1)",
        image: "File:unresolved-image",
        email: "not-an-email",
      }),
    ])
  );
  const [place] = result.body.places;

  assert.equal(place.name, null);
  assert.equal(place.address, null);
  assert.deepEqual(place.addressComponents, {
    street: null,
    houseNumber: null,
    suburb: null,
    city: null,
    postcode: null,
  });
  assert.equal(place.description, null);
  assert.equal(place.shortDescription, null);
  assert.equal(place.email, null);
  assert.equal(place.imageUrl, null);
  assert.equal(place.website, null);
  assert.equal(place.phone, null);
  assert.equal(place.cuisine, null);
  assert.equal(place.openingHours, null);
});

test("duplicate nodes merge conservatively and keep the most complete data", async () => {
  const result = await invokeHandler(async () =>
    overpassResponse([
      restaurantNode(2001, "Test Kitchen's", 7.18, 125.45, {
        website: "https://test.example",
      }),
      restaurantNode(2002, "test kitchens", 7.18004, 125.45003, {
        cuisine: "Filipino",
        phone: "555-0100",
        opening_hours: "Mo-Su 10:00-20:00",
      }),
    ])
  );

  assert.equal(result.body.places.length, 1);
  assert.equal(result.body.places[0].osmId, 2002);
  assert.equal(result.body.places[0].cuisine, "Filipino");
  assert.equal(result.body.places[0].website, "https://test.example");
  assert.equal(result.body.places[0].phone, "555-0100");
  assert.equal(
    result.body.places[0].openingHours,
    "Mo-Su 10:00-20:00",
  );
  assert.deepEqual(
    result.body.places[0].sourceReferences.map(({ osmType, osmId }) => ({
      osmType,
      osmId,
    })),
    [
      { osmType: "node", osmId: 2001 },
      { osmType: "node", osmId: 2002 },
    ],
  );
  assert.equal(result.normalization.deduplicatedPlaceCount, 1);
});

test("nearby node and way duplicates retain both OSM source references", async () => {
  const result = await invokeHandler(async () =>
    overpassResponse([
      restaurantNode(3001, "Sample Cafe", 7.18, 125.45, {
        amenity: "cafe",
        phone: "555-0200",
      }),
      {
        type: "way",
        id: 3002,
        center: { lat: 7.18002, lon: 125.45004 },
        tags: {
          amenity: "cafe",
          name: "sample cafe",
          cuisine: "Coffee shop",
          website: "https://cafe.example",
        },
      },
    ])
  );

  assert.equal(result.body.places.length, 1);
  assert.equal(result.body.places[0].phone, "555-0200");
  assert.equal(result.body.places[0].website, "https://cafe.example");
  assert.deepEqual(
    result.body.places[0].sourceReferences.map(({ osmType, osmId }) => ({
      osmType,
      osmId,
    })),
    [
      { osmType: "node", osmId: 3001 },
      { osmType: "way", osmId: 3002 },
    ],
  );
});

test("same-name branches farther apart remain separate", async () => {
  const result = await invokeHandler(async () =>
    overpassResponse([
      restaurantNode(4001, "Branch Restaurant", 7.18, 125.45),
      restaurantNode(4002, "Branch Restaurant", 7.181, 125.45),
    ])
  );

  assert.equal(result.body.places.length, 2);
  assert.deepEqual(
    result.body.places.map(({ osmId, sourceReferences }) => ({
      osmId,
      sourceCount: sourceReferences.length,
    })),
    [
      { osmId: 4001, sourceCount: 1 },
      { osmId: 4002, sourceCount: 1 },
    ],
  );
});

test("similar but unrelated names remain separate even when nearby", async () => {
  const result = await invokeHandler(async () =>
    overpassResponse([
      restaurantNode(5001, "Mang Inasal", 7.18, 125.45),
      restaurantNode(5002, "Mang Inasal Grill", 7.18001, 125.45001),
    ])
  );

  assert.equal(result.body.places.length, 2);
  assert.deepEqual(
    result.body.places.map(({ osmId }) => osmId),
    [5001, 5002],
  );
});

test("both endpoints fail without exposing upstream details publicly or in logs", async () => {
  const secretText = "Authorization: Bearer test-secret";
  const result = await invokeHandler(async (input) =>
    new Response(secretText, {
      status: String(input).includes(primaryHostname) ? 502 : 503,
    })
  );

  assert.equal(result.statusCode, 502);
  assert.deepEqual(result.body, {
    error: "The OpenStreetMap service returned an error.",
  });
  assert.equal(result.diagnostics.length, 2);
  assert.ok(result.diagnostics.every((attempt) =>
    attempt.errorMessage.startsWith("Upstream returned HTTP ")
  ));
  assert.equal(
    JSON.stringify({ body: result.body, logs: result.diagnostics })
      .includes(secretText),
    false,
  );
});

test("network exception diagnostics do not expose raw error details", async () => {
  const secretText = "Authorization: Bearer test-secret";
  const result = await invokeHandler(async () => {
    throw new TypeError(`fetch failed with ${secretText}`);
  });

  assert.equal(result.statusCode, 502);
  assert.deepEqual(result.body, {
    error: "The OpenStreetMap service could not be reached.",
  });
  assert.equal(result.diagnostics.length, 2);
  assert.ok(result.diagnostics.every((attempt) =>
    attempt.httpStatus === null &&
    !attempt.timedOut &&
    !attempt.responseParsingFailed &&
    attempt.errorMessage === "Network request failed."
  ));
  assert.equal(
    JSON.stringify({ body: result.body, logs: result.diagnostics })
      .includes(secretText),
    false,
  );
});

test("normalized equivalent bounds share a successful cached response", async () => {
  const handler = createPlacesHandler(createAsyncSuccessCache({
    ttlMs: 60_000,
    maxEntries: 10,
  }));
  let upstreamRequests = 0;
  const fetchImplementation = async () => {
    upstreamRequests += 1;
    return successfulOverpassResponse();
  };

  const first = await invokeHandler(fetchImplementation, { handler });
  const second = await invokeHandler(fetchImplementation, {
    handler,
    url: "/api/places?south=7.170&west=125.440&north=7.210&east=125.480",
  });

  assert.equal(first.statusCode, 200);
  assert.equal(second.statusCode, 200);
  assert.equal(upstreamRequests, 1);
  assert.deepEqual(second.body, first.body);
  assert.equal(second.requestSummary.cache, "hit");
});

test("failed upstream requests are not cached and can be retried", async () => {
  const handler = createPlacesHandler(createAsyncSuccessCache({
    ttlMs: 60_000,
    maxEntries: 10,
  }));
  let upstreamRequests = 0;
  const fetchImplementation = async () => {
    upstreamRequests += 1;
    if (upstreamRequests <= 2) {
      throw new TypeError("temporary network error");
    }
    return successfulOverpassResponse();
  };

  const failed = await invokeHandler(fetchImplementation, { handler });
  const retried = await invokeHandler(fetchImplementation, { handler });

  assert.equal(failed.statusCode, 502);
  assert.equal(retried.statusCode, 200);
  assert.equal(upstreamRequests, 3);
  assert.equal(retried.requestSummary.cache, "miss");
});

test("a failed request does not replace a prior successful cached response", async () => {
  const handler = createPlacesHandler(createAsyncSuccessCache({
    ttlMs: 60_000,
    maxEntries: 10,
  }));
  let upstreamRequests = 0;
  const fetchImplementation = async () => {
    upstreamRequests += 1;
    if (upstreamRequests > 1) throw new TypeError("must not replace cache");
    return overpassResponse([
      restaurantNode(901, "Cached Kitchen", 7.18, 125.45),
    ]);
  };

  const initial = await invokeHandler(fetchImplementation, { handler });
  const subsequent = await invokeHandler(fetchImplementation, { handler });

  assert.equal(initial.statusCode, 200);
  assert.equal(subsequent.statusCode, 200);
  assert.equal(upstreamRequests, 1);
  assert.equal(subsequent.body.places[0].osmId, 901);
  assert.equal(subsequent.requestSummary.cache, "hit");
});
