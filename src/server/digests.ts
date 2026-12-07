import { MongoServerError } from "mongodb";
import { generateDailyDigest } from "../domain/digest.ts";
import type { ImplicitAction } from "../domain/models.ts";
import { collections } from "./mongodb.ts";

export type Decision = Exclude<ImplicitAction["status"], "pending">;

export async function regenerateDigest(workspaceId: string, day: string) {
  const { thoughts, digests } = await collections();
  const filter = { workspaceId, day };

  for (let attempt = 0; attempt < 8; attempt++) {
    // Read the version first so a competing write during generation invalidates this snapshot.
    const current = await digests.findOne(filter);
    const entries = await thoughts.find(filter, { projection: { _id: 0 } }).sort({ capturedAt: 1, id: 1 }).toArray();
    const generated = generateDailyDigest({ ...filter, generatedAt: new Date().toISOString() }, entries);
    if (!current) {
      try {
        await digests.insertOne({ ...generated, version: 1 });
        return generated;
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000) continue;
        throw error;
      }
    }

    const decisions = new Map(current.previousDecisions?.map(({ id, status }) => [id, status]));
    for (const { id, status } of current.actions) {
      if (status !== "pending") decisions.set(id, status);
    }
    const actions = generated.actions.map((action) => ({
      ...action,
      status: decisions.get(action.id) ?? action.status,
    }));
    for (const { id } of actions) decisions.delete(id);

    const digest = { ...generated, actions };
    const result = await digests.replaceOne(
      { ...filter, version: current.version ?? { $exists: false } },
      {
        ...digest,
        version: (current.version ?? 0) + 1,
        previousDecisions: Array.from(decisions, ([id, status]) => ({ id, status })),
      },
    );
    if (result.matchedCount) return digest;
  }
  throw new Error("Digest changed repeatedly during regeneration.");
}

export async function saveDecision(workspaceId: string, day: string, id: string, status: Decision) {
  const { digests } = await collections();
  const updated = await digests.findOneAndUpdate(
    { workspaceId, day, "actions.id": id },
    { $set: { "actions.$.status": status }, $inc: { version: 1 } },
    { returnDocument: "after" },
  );
  return updated?.actions.find((action) => action.id === id);
}
