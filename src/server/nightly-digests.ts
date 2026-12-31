import { diaryDay } from "../domain/dates.ts";
import { regenerateDigest } from "./digests.ts";
import { collections, liveThought } from "./mongodb.ts";

export async function runNightlyDigests(runStartedAt: string) {
  const localDay = diaryDay(runStartedAt);
  // Subtract a calendar day without relying on the runner's time zone.
  const previous = new Date(localDay + "T00:00:00.000Z");
  previous.setUTCDate(previous.getUTCDate() - 1);
  const day = previous.toISOString().slice(0, 10);
  const { sessions, thoughts } = await collections();
  let processed = 0;

  for await (const { personal } of sessions.find({}, { projection: { _id: 0, personal: 1 } })) {
    if (!await thoughts.findOne({ workspaceId: personal, day, ...liveThought }, { projection: { _id: 1 } })) continue;
    await regenerateDigest(personal, day);
    processed += 1;
  }

  return { day, processed };
}
