import { closeCollections } from "../src/server/mongodb.ts";
import { runNightlyDigests } from "../src/server/nightly-digests.ts";

async function main() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri || /<[^>]+>/.test(uri)) {
    const problem = uri ? "contains a placeholder" : "is missing or empty";
    console.error(`MONGODB_URI ${problem}. Set the MONGODB_URI GitHub Actions secret to a complete connection string.`);
    process.exitCode = 1;
    return;
  }

  try {
    const { day, processed } = await runNightlyDigests(process.argv[2] ?? "");
    console.log(`Nightly digests for ${day}: ${processed} personal workspaces processed.`);
  } catch {
    console.error("Nightly digest generation failed. Check the run timestamp and MongoDB configuration, then retry.");
    process.exitCode = 1;
  } finally {
    await closeCollections();
  }
}

await main();
