import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchOpenStreetMapPlaces } from "./openStreetMapPlaces.ts";
import { formatReviewSummary } from "./restaurantPresentation.ts";

const source = {
  provider: "OpenStreetMap",
  attribution: "© OpenStreetMap contributors",
  license: "Open Database License (ODbL)",
  copyrightUrl: "https://www.openstreetmap.org/copyright",
};

const addressComponents = {
  street: "Rizal Street",
  houseNumber: "12",
  suburb: "Poblacion",
  city: "Davao City",
  postcode: "8000",
};

function validPlace(overrides = {}) {
  return {
    osmId: 101,
    osmType: "node",
    osmUrl: "https://www.openstreetmap.org/node/101",
    sourceReferences: [{
      osmId: 101,
      osmType: "node",
      osmUrl: "https://www.openstreetmap.org/node/101",
    }],
    address: "12, Rizal Street, Poblacion, Davao City, 8000",
    addressComponents,
    name: "Rizal Cafe",
    description: "Cafe description.",
    shortDescription: "Short cafe description.",
    latitude: 7.18,
    longitude: 125.45,
    category: "cafe",
    cuisine: "coffee_shop",
    email: "hello@cafe.example",
    imageUrl: "https://images.example/cafe.jpg",
    website: "cafe.example",
    phone: "+63 82 555 0100",
    openingHours: "Mo-Fr 09:00-17:00; PH off",
    ...overrides,
  };
}

async function mapPlaces(places) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ source, places }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  try {
    return await fetchOpenStreetMapPlaces(
      { south: 7.17, west: 125.44, north: 7.21, east: 125.48 },
      new AbortController().signal,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("enriched OSM data and all source references reach the restaurant model", async () => {
  const place = validPlace({
    sourceReferences: [
      {
        osmId: 101,
        osmType: "node",
        osmUrl: "https://www.openstreetmap.org/node/101",
      },
      {
        osmId: 202,
        osmType: "way",
        osmUrl: "https://www.openstreetmap.org/way/202",
      },
    ],
  });
  const [restaurant] = await mapPlaces([place]);

  assert.equal(restaurant.address, place.address);
  assert.deepEqual(restaurant.addressComponents, addressComponents);
  assert.equal(restaurant.description, place.description);
  assert.equal(restaurant.shortDescription, place.shortDescription);
  assert.equal(restaurant.imageUrl, place.imageUrl);
  assert.equal(restaurant.contactInformation.email, place.email);
  assert.equal(restaurant.contactInformation.website, place.website);
  assert.equal(restaurant.contactInformation.phone, place.phone);
  assert.equal(restaurant.openingHours, place.openingHours);
  assert.equal(restaurant.timezone, null);
  assert.equal(restaurant.operatingStatus, "unknown");
  assert.deepEqual(restaurant.source, {
    kind: "openstreetmap",
    osmId: 101,
    osmType: "node",
    url: "https://www.openstreetmap.org/node/101",
    sourceReferences: [
      {
        osmId: 101,
        osmType: "node",
        url: "https://www.openstreetmap.org/node/101",
      },
      {
        osmId: 202,
        osmType: "way",
        url: "https://www.openstreetmap.org/way/202",
      },
    ],
    attribution: source.attribution,
    license: source.license,
    copyrightUrl: source.copyrightUrl,
  });
});

test("missing optional OSM fields remain null or empty", async () => {
  const place = validPlace({
    address: null,
    addressComponents: {
      street: null,
      houseNumber: null,
      suburb: null,
      city: null,
      postcode: null,
    },
    name: null,
    description: null,
    shortDescription: null,
    cuisine: null,
    email: null,
    imageUrl: null,
    website: null,
    phone: null,
    openingHours: null,
  });
  const [restaurant] = await mapPlaces([place]);

  assert.equal(restaurant.address, null);
  assert.equal(restaurant.name, null);
  assert.equal(restaurant.description, null);
  assert.equal(restaurant.shortDescription, null);
  assert.equal(restaurant.imageUrl, null);
  assert.equal(restaurant.contactInformation.email, null);
  assert.equal(restaurant.contactInformation.website, null);
  assert.equal(restaurant.contactInformation.phone, null);
  assert.deepEqual(restaurant.cuisines, []);
  assert.equal(restaurant.openingHours, null);
  assert.equal(restaurant.rating, null);
  assert.equal(restaurant.reviewCount, null);
  assert.equal(formatReviewSummary(restaurant), "Reviews unavailable");
});

test("invalid source references reject the OSM response", async () => {
  const place = validPlace({
    sourceReferences: [
      {
        osmId: 101,
        osmType: "node",
        osmUrl: "https://www.openstreetmap.org/node/101",
      },
      {
        osmId: 202,
        osmType: "way",
        osmUrl: "https://www.openstreetmap.org/way/999",
      },
    ],
  });

  await assert.rejects(
    mapPlaces([place]),
    /invalid source reference/,
  );
});

test("OSM opening-hours expressions are preserved without deriving a status", async () => {
  const expression = "Mo-Fr 09:00-17:00; PH off";
  const [restaurant] = await mapPlaces([
    validPlace({ openingHours: expression }),
  ]);

  assert.equal(restaurant.openingHours, expression);
  assert.equal(restaurant.operatingStatus, "unknown");
  assert.equal(restaurant.timezone, null);
});
