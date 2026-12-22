import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const repository = "VjPazhani/mind-mirror";
const prefix = "https://github.com/" + repository;

export async function auditCI(markdown, pr, get) {
  const pull = await get("/pulls/" + pr);
  const head = pull.head.sha;
  const ids = new Set();
  for (const line of markdown.split(/\r?\n/)) {
    const links = [...line.matchAll(/\]\(([^)]+)\)/g)].map(match => match[1]);
    if (!line.startsWith("|") || !links.includes(prefix + "/pull/" + pr)) continue;
    for (const link of links) {
      if (!link.startsWith(prefix + "/actions/runs/")) continue;
      const match = link.slice((prefix + "/actions/runs/").length).match(/^(\d+)(?:\/job\/\d+)?$/);
      if (match) ids.add(match[1]);
    }
  }
  const results = [];
  for (const id of ids) {
    const run = await get("/actions/runs/" + id);
    const matches = run.head_sha === head && run.event === "pull_request"
      && run.path === ".github/workflows/ci.yml" && run.conclusion === "success";
    results.push({ id, sha: run.head_sha, event: run.event, workflow: run.path, conclusion: run.conclusion, matches });
  }
  return { pr, head, results, passed: results.some(run => run.matches) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [pr, file = "docs/CODEX_EVIDENCE_PACK.md"] = process.argv.slice(2);
    if (!/^[1-9]\d*$/.test(pr ?? "")) throw Error("Supply a positive PR number.");
    const result = await auditCI(await readFile(file, "utf8"), pr, async path => {
      const response = await fetch("https://api.github.com/repos/" + repository + path, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw Error(path + " returned HTTP " + response.status);
      return response.json();
    });
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.passed ? 0 : 1;
  } catch (error) {
    console.error("Verification incomplete:", error.message);
    process.exitCode = 2;
  }
}
