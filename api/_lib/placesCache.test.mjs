import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createAsyncSuccessCache,
  getBoundingBoxCacheKey,
} from "./placesCache.ts";

test("bounding-box cache keys normalize numeric formatting and negative zero", () => {
  const first = getBoundingBoxCacheKey({
    south: 7.17,
    west: 125.44,
    north: 7.21,
    east: 125.48,
  });
  const second = getBoundingBoxCacheKey({
    south: 7.17,
    west: 125.44,
    north: 7.21,
    east: 125.48,
  });

  assert.equal(first, second);
  assert.equal(
    getBoundingBoxCacheKey({ south: -0, west: 0, north: 1, east: 1 }),
    "0,0,1,1",
  );
});

test("equivalent concurrent requests share one loader", async () => {
  const cache = createAsyncSuccessCache({ ttlMs: 1_000, maxEntries: 10 });
  let loadCount = 0;
  let resolveLoad;
  const loadPromise = new Promise((resolve) => {
    resolveLoad = resolve;
  });
  const load = () => {
    loadCount += 1;
    return loadPromise;
  };

  const first = cache.getOrLoad("bounds", load);
  const second = cache.getOrLoad("bounds", load);
  await Promise.resolve();
  resolveLoad({ places: [] });
  const [firstResult, secondResult] = await Promise.all([first, second]);

  assert.equal(loadCount, 1);
  assert.equal(firstResult.value, secondResult.value);
  assert.equal(firstResult.deduplicated, false);
  assert.equal(secondResult.deduplicated, true);
});

test("failed refreshes are not cached and a later successful load is cached", async () => {
  let currentTime = 0;
  const cache = createAsyncSuccessCache({
    ttlMs: 10,
    maxEntries: 10,
    now: () => currentTime,
  });
  let loadCount = 0;

  await cache.getOrLoad("bounds", async () => {
    loadCount += 1;
    return "initial response";
  });
  currentTime = 10;
  await assert.rejects(
    cache.getOrLoad("bounds", async () => {
      loadCount += 1;
      throw new Error("upstream failed");
    }),
    /upstream failed/,
  );
  const recovered = await cache.getOrLoad("bounds", async () => {
    loadCount += 1;
    return "successful response";
  });
  const cached = await cache.getOrLoad("bounds", async () => {
    loadCount += 1;
    return "unexpected response";
  });

  assert.equal(loadCount, 3);
  assert.equal(recovered.value, "successful response");
  assert.equal(recovered.cacheHit, false);
  assert.equal(cached.value, "successful response");
  assert.equal(cached.cacheHit, true);
});

test("expired values are refreshed", async () => {
  let currentTime = 0;
  const cache = createAsyncSuccessCache({
    ttlMs: 10,
    maxEntries: 10,
    now: () => currentTime,
  });

  await cache.getOrLoad("bounds", () => "one");
  currentTime = 11;
  const refreshed = await cache.getOrLoad("bounds", () => "refreshed");

  assert.equal(refreshed.value, "refreshed");
  assert.equal(refreshed.cacheHit, false);
});

test("cache size remains bounded by evicting the oldest entry", async () => {
  const cache = createAsyncSuccessCache({ ttlMs: 1_000, maxEntries: 1 });

  await cache.getOrLoad("first", () => "one");
  await cache.getOrLoad("second", () => "two");
  const firstAfterEviction = await cache.getOrLoad("first", () => "refreshed");

  assert.equal(firstAfterEviction.value, "refreshed");
  assert.equal(firstAfterEviction.cacheHit, false);
});
