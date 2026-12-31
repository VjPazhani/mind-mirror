import { randomUUID } from "node:crypto";
import { MongoServerError } from "mongodb";
import { createThought } from "../domain/classification.ts";
import { removeMoment } from "../domain/digest.ts";
import { sampleDay, sampleThoughts } from "../fixtures/sample-day.ts";
import { collections, liveThought } from "./mongodb.ts";

export async function captureThought(workspaceId: string, text: string, receipt?: { id: string; capturedAt: string }) {
  const thought = createThought({ id: randomUUID(), capturedAt: new Date().toISOString(), ...receipt, workspaceId, text });
  const { thoughts } = await collections();
  if (receipt) {
    const { workspaceId, id, ...fields } = thought;
    return thoughts.findOneAndUpdate({ workspaceId, id }, { $setOnInsert: fields }, {
      upsert: true, returnDocument: "after", projection: { _id: 0 },
    });
  }
  await thoughts.insertOne({ ...thought });
  return thought;
}

export async function listDiary(workspaceId: string, day: string) {
  const { thoughts, digests } = await collections();
  const filter = { workspaceId, day };
  const [entries, digest] = await Promise.all([
    thoughts.find({ ...filter, ...liveThought }, { projection: { _id: 0 } }).sort({ capturedAt: 1, id: 1 }).toArray(),
    digests.findOne(filter, { projection: { _id: 0, version: 0, previousDecisions: 0, momentCorrections: 0 } }),
  ]);
  if (!digest || digest.deletionFence) return { workspaceId, day, thoughts: entries, digest: null };
  const ids = new Set(entries.map(entry => entry.id));
  const moments = Object.values(digest.moments).flat().filter(id => !ids.has(id))
    .reduce((groups, id) => removeMoment(groups, id), digest.moments);
  return { workspaceId, day, thoughts: entries, digest: {
    ...digest, moments, actions: digest.actions.filter(action => ids.has(action.sourceThoughtId)),
  } };
}

export async function deleteThought(workspaceId: string, id: string) {
  const { thoughts, digests } = await collections();
  // Keep the offline receipt but erase its text so delayed saves cannot recreate the note.
  const thought = await thoughts.findOneAndUpdate({ workspaceId, id }, { $set: { text: "", deleted: true } },
    { returnDocument: "after" });
  if (!thought) return null;

  const { day } = thought;
  const filter = { workspaceId, day };
  for (let attempt = 0; attempt < 8; attempt++) {
    const digest = await digests.findOne(filter);
    if (!digest) {
      // Fence off an overlapping first reflection that captured the old thought list.
      try {
        await digests.insertOne({
          ...filter, id: "digest:" + workspaceId + ":" + day, generatedAt: new Date().toISOString(),
          moments: {}, actions: [], version: 1, deletionFence: true,
        });
        return listDiary(workspaceId, day);
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000) continue;
        throw error;
      }
    }
    const result = await digests.replaceOne({ ...filter, version: digest.version ?? { $exists: false } }, {
      ...digest,
      moments: removeMoment(digest.moments, id),
      actions: digest.actions.filter(action => action.sourceThoughtId !== id),
      previousDecisions: digest.previousDecisions?.filter(action => (action.sourceThoughtId ?? action.id.replace(/^action:/, "")) !== id),
      momentCorrections: digest.momentCorrections?.filter(entry => entry.id !== id),
      version: (digest.version ?? 0) + 1,
    });
    if (result.matchedCount) return listDiary(workspaceId, day);
  }
  throw new Error("Reflection changed repeatedly during deletion.");
}

export async function loadSampleDay(workspaceId: string) {
  const { thoughts } = await collections();
  const entries = sampleThoughts.map(({ id, text, capturedAt }) => createThought({ id, text, capturedAt, workspaceId }));
  await thoughts.bulkWrite(entries.map(({ id, workspaceId, ...fields }) => ({
    updateOne: {
      filter: { workspaceId, id },
      update: { $setOnInsert: fields },
      upsert: true,
    },
  })), { ordered: false });
  return listDiary(workspaceId, sampleDay);
}
