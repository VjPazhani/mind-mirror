import assert from "node:assert/strict";
import { test } from "node:test";
import { createThought } from "../../src/domain/classification.ts";
import { nextDiaryDay } from "../../src/domain/dates.ts";
import { generateDailyDigest, moveMoment } from "../../src/domain/digest.ts";

test("moves a moment once, keeps other thoughts, and drops empty groups", () => {
  const original = { Knowledge: ["kind"], "Wholesome Moment": ["win"], Work: ["task"] };
  const corrected = moveMoment(original, "kind", "Wholesome Moment");
  assert.deepEqual(corrected, { "Wholesome Moment": ["win", "kind"], Work: ["task"] });
  assert.deepEqual(original.Knowledge, ["kind"]);
  assert.deepEqual(moveMoment(corrected, "kind", "Wholesome Moment"), corrected);
});

const input = { workspaceId: "diary", day: "2026-12-03", generatedAt: "2026-12-03T18:45:00Z" };

function capture(id: string, text: string, capturedAt = "2026-12-03T08:00:00Z", workspaceId = "diary") {
  return createThought({ id, text, capturedAt, workspaceId });
}

test("builds a scoped digest with chronological moments and a next-day action at Kolkata midnight", () => {
  const beforeMidnight = capture("work", "I’ll send the slides tomorrow.", "2026-12-03T18:29:59.999Z");
  const atMidnight = capture("next-day", "I’ll call Maya tomorrow.", "2026-12-03T18:30:00Z");
  const thoughts = [
    beforeMidnight,
    atMidnight,
    capture("vent", "ugh, the meeting was awful"),
    capture("win-later", "proud I finished early", "2026-12-03T08:45:00Z"),
    capture("win-earlier", "mum laughed halfway through her joke", "2026-12-03T13:45:00+05:30"),
    capture("other-workspace", "I’ll pay the bill tomorrow", undefined, "other"),
    capture("blank", " "),
  ];

  assert.equal(beforeMidnight.day, "2026-12-03");
  assert.equal(atMidnight.day, "2026-12-04");
  const digest = generateDailyDigest(input, Object.freeze(thoughts));
  assert.deepEqual(digest, {
    ...input,
    id: "digest:diary:2026-12-03",
    moments: {
      Work: ["work"],
      "Vent/Negative Thought": ["vent"],
      "Wholesome Moment": ["win-earlier", "win-later"],
    },
    actions: [{
      id: "action:work",
      sourceThoughtId: "work",
      text: "Send the slides.",
      category: "Work",
      targetDay: "2026-12-04",
      confidence: 0.95,
      status: "pending",
    }],
  });
  assert.deepEqual(generateDailyDigest(input, thoughts), digest);

  const nextDigest = generateDailyDigest({ ...input, day: atMidnight.day }, thoughts);
  assert.equal(nextDigest.actions[0].sourceThoughtId, "next-day");
  assert.equal(nextDigest.actions[0].targetDay, "2026-12-05");
});

test("ranks by confidence then capture time and caps actions at three without dropping reflection moments", () => {
  const thoughts = [
    capture("later-firm", "I’ll call Maya tomorrow", "2026-12-03T14:00:00Z"),
    capture("weak", "I can buy milk tomorrow", "2026-12-03T07:00:00Z"),
    capture("obligation", "I need to pay the bill tomorrow", "2026-12-03T09:00:00Z"),
    capture("earlier-firm", "I’ll reply to Raj tomorrow", "2026-12-03T10:00:00Z"),
  ];

  const digest = generateDailyDigest(input, thoughts);
  assert.deepEqual(digest.actions.map((action) => action.sourceThoughtId), [
    "earlier-firm", "later-firm", "obligation",
  ]);
  assert.deepEqual(digest.actions.map((action) => action.confidence), [0.95, 0.95, 0.85]);
  assert.deepEqual(digest.moments["Action/Task"], ["weak", "obligation", "earlier-firm", "later-firm"]);
  assert.equal(thoughts[0].id, "later-firm");
});

test("offers zero actions when there are only reflections or no thoughts", () => {
  const vent = capture("vent", "ugh tomorrow looks awful");
  const wholesome = capture("win", "the joke made my day");
  const digest = generateDailyDigest(input, [vent, wholesome]);
  assert.deepEqual(digest.actions, []);
  assert.deepEqual(digest.moments, { "Vent/Negative Thought": ["vent"], "Wholesome Moment": ["win"] });
  assert.deepEqual(generateDailyDigest(input, []).moments, {});
});

test("advances diary dates across month, leap day, and year boundaries", () => {
  assert.equal(nextDiaryDay("2028-02-28"), "2028-02-29");
  assert.equal(nextDiaryDay("2028-02-29"), "2028-03-01");
  assert.equal(nextDiaryDay("2026-12-31"), "2027-01-01");
  assert.throws(() => nextDiaryDay("2026-02-29"), RangeError);
});
