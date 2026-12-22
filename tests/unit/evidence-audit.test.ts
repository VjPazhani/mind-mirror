import assert from "node:assert/strict";
import { test } from "node:test";
import { auditCI } from "../../.agents/skills/audit-evidence-pack/scripts/check-ci.mjs";

const root = "https://github.com/VjPazhani/mind-mirror";
const row = (id: number) => `| [PR #17](${root}/pull/17) | [CI](${root}/actions/runs/${id}) |`;
const lookup = async (path: string) => {
  if (path.startsWith("/pulls/")) return { head: { sha: "current" } };
  return {
    head_sha: path === "/actions/runs/1" ? "older" : "current",
    event: "pull_request",
    path: ".github/workflows/ci.yml",
    conclusion: path === "/actions/runs/3" ? "failure" : "success",
  };
};

test("a successful run on an older commit cannot verify the final head", async () => {
  const audit = await auditCI(row(1), 17, lookup);
  assert.equal(audit.passed, false);
  assert.equal(audit.results[0].sha, "older");
});

test("historical evidence can coexist with a verified final run", async () => {
  assert.equal((await auditCI(row(1) + "\n" + row(2), 17, lookup)).passed, true);
});

test("a failed run or absent PR citation cannot pass", async () => {
  assert.equal((await auditCI(row(3), 17, lookup)).passed, false);
  assert.equal((await auditCI(row(2), 18, lookup)).passed, false);
});
