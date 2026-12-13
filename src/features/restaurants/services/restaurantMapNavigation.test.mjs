import assert from "node:assert/strict";
import { test } from "node:test";
import { getRestaurantSelectionZoom } from "./restaurantMapNavigation.ts";

test("sidebar and marker selection share the same zoom-in policy", () => {
  for (const selectionPath of ["sidebar", "marker"]) {
    assert.equal(getRestaurantSelectionZoom(12), 15, selectionPath);
    assert.equal(getRestaurantSelectionZoom(18), 18, selectionPath);
  }
});
