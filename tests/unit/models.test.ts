import assert from "node:assert/strict";
import { test } from "node:test";
import { thoughtCategories } from "../../src/domain/models.ts";

test("the domain exposes the six diary categories", () => {
  assert.deepEqual(thoughtCategories, [
    "Action/Task",
    "Work",
    "Health",
    "Knowledge",
    "Vent/Negative Thought",
    "Wholesome Moment",
  ]);
});
