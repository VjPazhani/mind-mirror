import { MongoClient, MongoServerError } from "mongodb";

async function checkDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri || /<[^>]+>/.test(uri)) {
    console.error("Set MONGODB_URI in .env.local and replace any Atlas placeholders with your database credentials.");
    process.exitCode = 1;
    return;
  }

  let client: MongoClient | undefined;
  try {
    client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    const db = client.db(process.env.MONGODB_DB || "mind_mirror");
    await db.command({ ping: 1 });
    await db.collection("thoughts").findOne({}, { projection: { _id: 1 } });
    console.log("MongoDB ping and diary read check passed.");
  } catch (error) {
    if (error instanceof MongoServerError && [18, 8000].includes(Number(error.code))) {
      console.error("Check the database username and URL-encoded password.");
    } else if (error instanceof MongoServerError && error.code === 13) {
      console.error("Check the database user's permissions for MONGODB_DB.");
    } else {
      console.error("MongoDB check failed. Check the URI, cluster status, network, and Atlas IP access list.");
    }
    process.exitCode = 1;
  } finally {
    await client?.close();
  }
}

await checkDatabase();
