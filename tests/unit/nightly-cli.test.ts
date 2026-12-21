import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../../scripts/nightly-digests.ts", import.meta.url));

for (const [label, uri] of [
  ["missing", undefined],
  ["empty", ""],
  ["whitespace-only", "   "],
  ["placeholder", "mongodb://<username>:test-marker@"],
] as const) {
  test(`nightly CLI diagnoses ${label} MongoDB configuration without printing it`, () => {
    // Use an isolated environment so this test can never pick up a developer's database.
    const result = spawnSync(process.execPath, [script, "2026-12-18T18:45:00Z"], {
      env: { NODE_ENV: "test", MONGODB_URI: uri },
      encoding: "utf8",
    });

    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /MONGODB_URI/);
    assert.match(result.stderr, label === "placeholder" ? /placeholder/ : /missing or empty/);
    assert.match(result.stderr, /Actions secret/);
    assert.doesNotMatch(result.stderr, /mongodb:\/\/|test-marker/);
  });
}
