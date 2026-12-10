import { MongoClient } from "mongodb";
import type { DailyDigest, ImplicitAction, Thought } from "../domain/models.ts";

export interface StoredDigest extends DailyDigest {
  version?: number;
  previousDecisions?: Pick<ImplicitAction, "id" | "status">[];
}

export interface WorkspaceSession {
  _id: string;
  personal: string;
  demo: string;
}

async function connect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is required");

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    const db = client.db(process.env.MONGODB_DB || "mind_mirror");
    const thoughts = db.collection<Thought>("thoughts");
    const digests = db.collection<StoredDigest>("digests");
    const sessions = db.collection<WorkspaceSession>("workspace_sessions");
    await Promise.all([
      thoughts.createIndex({ workspaceId: 1, id: 1 }, { unique: true }),
      thoughts.createIndex({ workspaceId: 1, day: 1, capturedAt: 1, id: 1 }),
      digests.createIndex({ workspaceId: 1, day: 1 }, { unique: true }),
    ]);
    return { thoughts, digests, sessions, client };
  } catch (error) {
    await client.close();
    throw error;
  }
}

let connection: ReturnType<typeof connect> | undefined;

export function collections() {
  connection ??= connect().catch((error: unknown) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

export async function closeCollections() {
  const pending = connection;
  connection = undefined;
  if (pending) await (await pending).client.close();
}
