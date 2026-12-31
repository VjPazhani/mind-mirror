import { MongoServerError } from "mongodb";
import { generateDailyDigest, moveMoment } from "../domain/digest.ts";
import type { Category, ImplicitAction } from "../domain/models.ts";
import { collections, liveThought } from "./mongodb.ts";

export type Decision = Exclude<ImplicitAction["status"], "pending">;

export async function regenerateDigest(workspaceId: string, day: string) {
  const { thoughts, digests } = await collections();
  const filter = { workspaceId, day };

  for (let attempt = 0; attempt < 8; attempt++) {
    // Read the version first so a competing write during generation invalidates this snapshot.
    const current = await digests.findOne(filter);
    const entries = await thoughts.find({ ...filter, ...liveThought }, { projection: { _id: 0 } })
      .sort({ capturedAt: 1, id: 1 }).toArray();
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

    for (const { id, category } of current.momentCorrections ?? []) {
      if (entries.some(entry => entry.id === id)) generated.moments = moveMoment(generated.moments, id, category);
    }
    const decisions = new Map(current.previousDecisions?.map(action => [action.id, action]));
    for (const action of current.actions) {
      if (action.status !== "pending") decisions.set(action.id, action);
    }
    for (const action of generated.actions) {
      const decision = decisions.get(action.id);
      if (!decision) continue;
      action.status = decision.status;
      if (decision.followUp) action.followUp = decision.followUp;
      decisions.delete(action.id);
    }

    const result = await digests.replaceOne(
      { ...filter, version: current.version ?? { $exists: false } },
      {
        ...generated,
        version: (current.version ?? 0) + 1,
        previousDecisions: Array.from(decisions.values()),
        momentCorrections: current.momentCorrections ?? [],
      },
    );
    if (result.matchedCount) return generated;
  }
  throw new Error("Digest changed repeatedly during regeneration.");
}

export async function correctMoment(workspaceId: string, day: string, id: string, category: Category) {
  const { digests } = await collections();
  const filter = { workspaceId, day };
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await digests.findOne(filter);
    if (!current || !Object.values(current.moments).some(ids => ids.includes(id))) return null;
    const moments = moveMoment(current.moments, id, category);
    const momentCorrections = [...(current.momentCorrections ?? []).filter(entry => entry.id !== id), { id, category }];
    const result = await digests.updateOne(
      { ...filter, version: current.version ?? { $exists: false } },
      { $set: { moments, momentCorrections }, $inc: { version: 1 } },
    );
    if (result.matchedCount) return moments;
  }
  throw new Error("Digest changed repeatedly during category correction.");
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
