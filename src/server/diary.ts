import { randomUUID } from "node:crypto";
import { createThought } from "../domain/classification.ts";
import { sampleDay, sampleThoughts } from "../fixtures/sample-day.ts";
import { collections } from "./mongodb.ts";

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
    thoughts.find(filter, { projection: { _id: 0 } }).sort({ capturedAt: 1, id: 1 }).toArray(),
    digests.findOne(filter, { projection: { _id: 0, version: 0, previousDecisions: 0, momentCorrections: 0 } }),
  ]);
  return { workspaceId, day, thoughts: entries, digest };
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
