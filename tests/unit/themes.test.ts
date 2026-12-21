import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveTheme, themeChoice, themes } from "../../src/components/themes.ts";

test("automatic scenery changes at 05:00, 16:00 and 19:00 local time", () => {
  for (const hour of [0, 4, 19, 23]) assert.equal(resolveTheme("automatic", hour), "night");
  for (const hour of [5, 12, 15]) assert.equal(resolveTheme("automatic", hour), "morning");
  for (const hour of [16, 18]) assert.equal(resolveTheme("automatic", hour), "evening");
});

test("each manual selection stays fixed through every hour, including winter", () => {
  for (const theme of themes) {
    for (let hour = 0; hour < 24; hour++) assert.equal(resolveTheme(themeChoice(theme), hour), theme);
  }
});

test("missing, automatic and invalid saved choices fall back to the clock", () => {
  for (const value of [null, "automatic", "unknown", "", "constructor"]) {
    assert.equal(resolveTheme(themeChoice(value), 18), "evening");
  }
});
