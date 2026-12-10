import { closeCollections } from "../src/server/mongodb.ts";
import { runNightlyDigests } from "../src/server/nightly-digests.ts";

try {
  const { day, processed } = await runNightlyDigests(process.argv[2] ?? "");
  console.log(`Nightly digests for ${day}: ${processed} personal workspaces processed.`);
} catch {
  console.error("Nightly digest generation failed. Check the run timestamp and MongoDB configuration, then retry.");
  process.exitCode = 1;
} finally {
  await closeCollections();
}
