import assert from "node:assert/strict";
import { test } from "node:test";
import { createRestaurantsHandler } from "./restaurants.ts";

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

async function invokeHandler(handler, {
  method = "GET",
  url = "/api/restaurants",
} = {}) {
  const response = makeResponse();
  await handler({
    method,
    url,
    headers: { host: "localhost" },
  }, response);
  return {
    statusCode: response.statusCode,
    headers: response.headers,
    body: JSON.parse(response.body),
  };
}

test("the endpoint returns a paginated database result", async () => {
  const restaurant = { id: "database-restaurant" };
  let receivedOptions;
  const handler = createRestaurantsHandler(() => ({
    async getRestaurants(options) {
      receivedOptions = options;
      return [restaurant];
    },
  }));
  const result = await invokeHandler(handler, {
    url: "/api/restaurants?limit=1&offset=2",
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(receivedOptions, { limit: 1, offset: 2 });
  assert.deepEqual(result.body, {
    restaurants: [restaurant],
    limit: 1,
    offset: 2,
    hasMore: true,
  });
});

test("invalid query parameters are rejected before database access", async () => {
  let repositoryRequested = false;
  const handler = createRestaurantsHandler(() => {
    repositoryRequested = true;
    return { async getRestaurants() { return []; } };
  });
  const result = await invokeHandler(handler, {
    url: "/api/restaurants?limit=0",
  });

  assert.equal(result.statusCode, 400);
  assert.match(result.body.error, /limit must be from/);
  assert.equal(repositoryRequested, false);
});

test("database failures return a safe error without logging connection details", async () => {
  const logged = [];
  const originalError = console.error;
  console.error = (...args) => logged.push(args);

  try {
    const handler = createRestaurantsHandler(() => ({
      async getRestaurants() {
        throw new Error(
          "failed to connect postgres://user:secret@db.example/app",
        );
      },
    }));
    const result = await invokeHandler(handler);

    assert.equal(result.statusCode, 503);
    assert.deepEqual(result.body, {
      error: "Restaurant records are currently unavailable.",
    });
    assert.doesNotMatch(JSON.stringify(result.body), /secret|db\.example/);
    assert.doesNotMatch(JSON.stringify(logged), /secret|db\.example/);
  } finally {
    console.error = originalError;
  }
});

test("non-GET requests are rejected", async () => {
  const handler = createRestaurantsHandler(() => ({
    async getRestaurants() {
      throw new Error("must not be called");
    },
  }));
  const result = await invokeHandler(handler, { method: "POST" });

  assert.equal(result.statusCode, 405);
  assert.equal(result.headers.get("Allow"), "GET");
});
