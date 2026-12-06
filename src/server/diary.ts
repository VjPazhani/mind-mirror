import { randomUUID } from "node:crypto";
import { createThought } from "../domain/classification.ts";
import { sampleDay, sampleThoughts } from "../fixtures/sample-day.ts";
import { collections } from "./mongodb.ts";

export async function captureThought(workspaceId: string, text: string) {
  const thought = createThought({ id: randomUUID(), workspaceId, text, capturedAt: new Date().toISOString() });
  const { thoughts } = await collections();
  await thoughts.insertOne({ ...thought });
  return thought;
}

export async function listDiary(workspaceId: string, day: string) {
  const { thoughts, digests } = await collections();
  const filter = { workspaceId, day };
  const [entries, digest] = await Promise.all([
    thoughts.find(filter, { projection: { _id: 0 } }).sort({ capturedAt: 1, id: 1 }).toArray(),
    digests.findOne(filter, { projection: { _id: 0, version: 0, previousDecisions: 0 } }),
  ]);
  return { day, thoughts: entries, digest };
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
