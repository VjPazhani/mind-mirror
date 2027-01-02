import { MongoClient } from "mongodb";
import type { DailyDigest, Thought } from "../domain/models.ts";
import type { SavedDecision } from "../domain/morning.ts";

export interface StoredDigest extends DailyDigest {
  version?: number;
  previousDecisions?: SavedDecision[];
  momentCorrections?: { id: string; category: Thought["category"] }[];
  deletionFence?: true;
}

export type StoredThought = Thought & { deleted?: true };
export const liveThought = { deleted: { $ne: true } } as const;

export interface WorkspaceSession {
  _id: string;
  personal: string;
  demo: string;
  accountKeyHash?: string;
  googleSubject?: string;
}

export interface GoogleSignIn {
  _id: string;
  browserHash: string;
  personal?: string;
  verifier: string;
  nonce: string;
  purpose: "signIn" | "link" | "migrate";
  expiresAt: Date;
}

async function connect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is required");

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    const db = client.db(process.env.MONGODB_DB || "mind_mirror");
    const thoughts = db.collection<StoredThought>("thoughts");
    const digests = db.collection<StoredDigest>("digests");
    const sessions = db.collection<WorkspaceSession>("workspace_sessions");
    const accountSessions = db.collection<WorkspaceSession & { expiresAt: Date }>("account_sessions");
    const googleSignIns = db.collection<GoogleSignIn>("google_sign_ins");
    await Promise.all([
      thoughts.createIndex({ workspaceId: 1, id: 1 }, { unique: true }),
      thoughts.createIndex({ workspaceId: 1, day: 1, capturedAt: 1, id: 1 }),
      digests.createIndex({ workspaceId: 1, day: 1 }, { unique: true }),
      sessions.createIndex({ accountKeyHash: 1 }, { unique: true, sparse: true }),
      sessions.createIndex({ googleSubject: 1 }, { unique: true, sparse: true }),
      sessions.createIndex({ personal: 1 }),
      accountSessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      googleSignIns.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ]);
    return { thoughts, digests, sessions, accountSessions, googleSignIns, client };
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
