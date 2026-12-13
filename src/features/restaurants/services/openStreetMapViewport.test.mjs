import assert from "node:assert/strict";
import { test } from "node:test";
import {
  initialOpenStreetMapViewportState,
  mergeOpenStreetMapPlaces,
  rejectOpenStreetMapViewportRequest,
  resolveOpenStreetMapViewportRequest,
  startOpenStreetMapViewportRequest,
} from "./openStreetMapViewport.ts";

function osmPlace(references, overrides = {}) {
  const [representative] = references;
  return {
    id: `osm:${representative.osmType}:${representative.osmId}`,
    name: "Harbor Cafe",
    description: null,
    address: null,
    coordinates: { latitude: 7.19, longitude: 125.45 },
    cuisines: [],
    categories: [],
    contactInformation: { phone: null, email: null, website: null },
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
    source: {
      kind: "openstreetmap",
      osmId: representative.osmId,
      osmType: representative.osmType,
      url: representative.url,
      sourceReferences: references,
      attribution: "© OpenStreetMap contributors",
      license: "Open Database License (ODbL)",
      copyrightUrl: "https://www.openstreetmap.org/copyright",
    },
    rating: null,
    reviewCount: null,
    createdAt: null,
    updatedAt: null,
    ...overrides,
  };
}

function reference(osmType, osmId) {
  return {
    osmType,
    osmId,
    url: `https://www.openstreetmap.org/${osmType}/${osmId}`,
  };
}

test("a pending viewport request retains map markers but clears current results", () => {
  const prior = osmPlace([reference("node", 10)]);
  const succeeded = resolveOpenStreetMapViewportRequest(
    startOpenStreetMapViewportRequest(
      initialOpenStreetMapViewportState,
      "first",
    ),
    "first",
    [prior],
    new AbortController().signal,
  );
  const pending = startOpenStreetMapViewportRequest(succeeded, "second");

  assert.equal(pending.status, "loading");
  assert.deepEqual(pending.currentResults, []);
  assert.deepEqual(pending.mapResults, [prior]);
});

test("retained and new OSM results deduplicate by source references, not names", () => {
  const oldReference = reference("node", 10);
  const relationReference = reference("relation", 11);
  const retained = osmPlace([oldReference]);
  const updated = osmPlace(
    [oldReference, relationReference],
    { description: "Updated from the latest viewport." },
  );
  const sameNameDifferentPlace = osmPlace(
    [reference("way", 12)],
    { id: "osm:way:12" },
  );

  const merged = mergeOpenStreetMapPlaces(
    [retained],
    [updated, sameNameDifferentPlace],
  );

  assert.equal(merged.length, 2);
  assert.equal(merged[0].description, updated.description);
  assert.deepEqual(
    merged[0].source.sourceReferences.map((item) => item.osmId),
    [10, 11],
  );
  assert.equal(merged[1].id, "osm:way:12");
});

test("stale and aborted viewport responses cannot replace current results", () => {
  const oldPlace = osmPlace([reference("node", 10)]);
  const newPlace = osmPlace([reference("node", 20)]);
  const state = startOpenStreetMapViewportRequest(
    startOpenStreetMapViewportRequest(
      initialOpenStreetMapViewportState,
      "old",
    ),
    "new",
  );
  const controller = new AbortController();

  assert.equal(
    resolveOpenStreetMapViewportRequest(
      state,
      "old",
      [oldPlace],
      controller.signal,
    ),
    state,
  );

  const abortedController = new AbortController();
  abortedController.abort();
  assert.equal(
    resolveOpenStreetMapViewportRequest(
      state,
      "new",
      [newPlace],
      abortedController.signal,
    ),
    state,
  );

  const current = resolveOpenStreetMapViewportRequest(
    state,
    "new",
    [newPlace],
    controller.signal,
  );
  assert.deepEqual(current.currentResults, [newPlace]);
  assert.deepEqual(current.mapResults, [newPlace]);
});

test("a current request error preserves retained map results", () => {
  const prior = osmPlace([reference("node", 10)]);
  const succeeded = resolveOpenStreetMapViewportRequest(
    startOpenStreetMapViewportRequest(
      initialOpenStreetMapViewportState,
      "first",
    ),
    "first",
    [prior],
    new AbortController().signal,
  );
  const pending = startOpenStreetMapViewportRequest(succeeded, "second");
  const failed = rejectOpenStreetMapViewportRequest(
    pending,
    "second",
    "Request failed.",
    new AbortController().signal,
  );

  assert.equal(failed.status, "error");
  assert.equal(failed.error, "Request failed.");
  assert.deepEqual(failed.currentResults, []);
  assert.deepEqual(failed.mapResults, [prior]);
});

test("the retained map cache covers only the latest two successful viewports", () => {
  const firstPlace = osmPlace([reference("node", 10)]);
  const secondPlace = osmPlace([reference("node", 20)]);
  const thirdPlace = osmPlace([reference("node", 30)]);
  const firstSuccess = resolveOpenStreetMapViewportRequest(
    startOpenStreetMapViewportRequest(
      initialOpenStreetMapViewportState,
      "first",
    ),
    "first",
    [firstPlace],
    new AbortController().signal,
  );
  const secondSuccess = resolveOpenStreetMapViewportRequest(
    startOpenStreetMapViewportRequest(firstSuccess, "second"),
    "second",
    [secondPlace],
    new AbortController().signal,
  );
  const thirdSuccess = resolveOpenStreetMapViewportRequest(
    startOpenStreetMapViewportRequest(secondSuccess, "third"),
    "third",
    [thirdPlace],
    new AbortController().signal,
  );

  assert.deepEqual(
    thirdSuccess.mapResults.map((place) => place.id),
    [secondPlace.id, thirdPlace.id],
  );
});
