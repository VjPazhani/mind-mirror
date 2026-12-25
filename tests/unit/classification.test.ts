import assert from "node:assert/strict";
import { test } from "node:test";
import { createThought, extractImplicitAction } from "../../src/domain/classification.ts";
import type { Category } from "../../src/domain/models.ts";

const stageOneExamples: readonly (readonly [string, Category, string?])[] = [
  [
    "ugh forgot to reply to Mo about the revised numbers. I’ll send them when I open my laptop tomorrow",
    "Work",
    "Send Mo the revised numbers when I open my laptop.",
  ],
  [
    "milk’s gone again lol. I can grab some on the way home tomorrow",
    "Action/Task",
    "Pick up milk on the way home.",
  ],
  [
    "knee was weird after cricket. gonna skip tomorrow’s run and take a walk instead",
    "Health",
    "Replace the planned run with a walk.",
  ],
  [
    "that article on database indexes finally clicked. gonna try the example tomorrow over lunch",
    "Knowledge",
    "Try the example from the article on database indexes over lunch.",
  ],
  [
    "feel awful for snapping at Arun in standup. I’ll ping him tomorrow morning and own it",
    "Work",
    "Message Arun in the morning and apologize for snapping in standup.",
  ],
  ["three meetings about the same slide. genuinely what did we even do today", "Vent/Negative Thought"],
  ["maybe I should become one of those people who goes to bed at 10 lol. wrecked today", "Health"],
  ["wait so reverse swing is about the condition of both sides of the ball? that explains yesterday", "Knowledge"],
  ["hit a straight drive clean for once and even the bowler grinned", "Wholesome Moment"],
  ["mum sent a voice note laughing halfway through her own joke. played it twice", "Wholesome Moment"],
];

function capture(text: string) {
  return createThought({ id: "note", workspaceId: "diary", capturedAt: "2026-12-03T18:29:59Z", text });
}

type ExpectedAction = readonly [note: string, action?: string];

const developmentNotes: readonly ExpectedAction[] = [
  ["Must return the library book tomorrow.", "Return the library book."],
  ["I'll bring the library book back tomorrow.", "Bring the library book back."],
  ["Need to hand back my spare badge tomorrow.", "Hand back my spare badge."],
  ["Ugh, another trip. I'll return those cables tomorrow.", "Return those cables."],
  ["Return policy changes tomorrow."],
  ["Maybe I'll return the lamp tomorrow."],
  ["Mira said she'll return the umbrella tomorrow."],
  ["Got a message about the return window. So annoyed."],
  ["Return the borrowed tent tomorrow.", "Return the borrowed tent."],
  ["I'll return to normal tomorrow."],
];

const heldOutNotes: readonly ExpectedAction[] = [
  ["Gotta return my cousin's helmet tmrw.", "Return my cousin's helmet."],
  ["Tomorrow morning, I will hand back the room key.", "Hand back the room key in the morning."],
  ["The return train leaves tomorrow."],
  ["I wish I could hand back the uniform tomorrow."],
  ["Dev must return the camera tomorrow."],
  ["That was a frustrating afternoon at the returns desk."],
  ["I'll return the projector next week."],
  ["I promised to return her charger tomorrow.", "Return her charger."],
  ["Return tickets go on sale tomorrow."],
  ["I'll call the repair shop tomorrow.", "Call the repair shop."],
];

for (const [group, notes] of [["development", developmentNotes], ["held-out", heldOutNotes]] as const) {
  for (const [note, expected] of notes) {
    test(`${group} action: ${note}`, () => {
      assert.equal(extractImplicitAction(capture(note))?.text, expected);
    });
  }
}

test("saving the last mango slice is a wholesome moment", () => {
  const thought = capture("My sister saved me the last mango slice.");
  assert.equal(thought.category, "Wholesome Moment");
  assert.equal(extractImplicitAction(thought), undefined);
});

const freshNotes: readonly (readonly [string, Category, string?])[] = [
  ["Amma saved the last dosa for me. still warm too", "Wholesome Moment"],
  ["Neha saved me a seat on the packed bus", "Wholesome Moment"],
  ["My coworker saved me the last slice of cake!", "Wholesome Moment"],
  ["Ugh, everyone squeezed past me at the bus stop again.", "Vent/Negative Thought"],
  ["Wish I could sleep through the alarm for once.", "Health"],
  ["That tutorial saved me a whole afternoon of guessing.", "Knowledge"],
  ["Saved the last slide for my manager.", "Work"],
  ["Nobody saved me a seat. So annoyed.", "Vent/Negative Thought"],
  ["My brother laughed so hard he spilled his tea.", "Wholesome Moment"],
  ["I'll bring the spare charger tomorrow.", "Action/Task", "Bring the spare charger."],
  ["Ugh, missed the deadline. I'll email the client tomorrow.", "Work", "Email the client."],
  ["Jo saved me a seat. I'll call Jo tomorrow.", "Action/Task", "Call Jo."],
];

for (const [index, [text, category, action]] of freshNotes.entries()) {
  test(`fresh diary note ${index + 1}: ${text}`, () => {
    const thought = capture(text);
    assert.deepEqual([thought.category, extractImplicitAction(thought)?.text], [category, action]);
  });
}

for (const [index, [raw, category, actionText]] of stageOneExamples.entries()) {
  test(`Stage 1 example ${index + 1} classifies as ${category}`, () => {
    const thought = capture(raw);
    assert.equal(thought.text, raw);
    assert.equal(thought.category, category);
    assert.equal(thought.day, "2026-12-03");

    const action = extractImplicitAction(thought);
    if (actionText === undefined) {
      assert.equal(action, undefined);
    } else {
      assert.ok(action);
      assert.equal(action.text, actionText);
      assert.equal(action.category, category);
      assert.equal(action.targetDay, "2026-12-04");
      assert.equal(action.sourceThoughtId, thought.id);
      assert.equal(action.status, "pending");
      assert.ok(action.confidence > 0 && action.confidence <= 1);
    }
  });
}

for (const raw of [
  "",
  "  \n ",
  "ugh",
  "tomorrow",
  "I’ll be exhausted tomorrow.",
  "I’ll try harder tomorrow.",
  "I’ll check stuff tomorrow.",
  "I’ll take it easy tomorrow.",
  "Maybe I’ll call Raj tomorrow.",
  "If I have time I’ll call Raj tomorrow.",
  "I’ll call Raj tomorrow?",
  "She said I’ll call Raj tomorrow.",
  "Raj promised me a call tomorrow.",
  "Promised me a call tomorrow.",
  "Promised Raj a call sheet tomorrow.",
  "Told me I’d finish the slides tomorrow.",
  "Maya told Priya I’d send the slides tomorrow.",
  "Told Priya she’d send the slides tomorrow.",
  "Told Priya I’d send the slides tomorrow if they’re ready.",
  "I promised not to call Raj tomorrow.",
  "Promised Raj a call next week.",
  "I’d call Raj tomorrow.",
  "Raj needs to call Maya tomorrow.",
  "Raj must call Maya tomorrow.",
  "I must not call Maya tomorrow.",
  "Raj is gonna call Maya tomorrow.",
  "I don't think I'll call Raj tomorrow.",
  "I’ll call Raj, not tomorrow.",
  "I’ll call Raj the day after tomorrow.",
  "I’ll email Raj about tomorrow’s meeting.",
  "I’ll email Raj today about tomorrow’s meeting.",
  "I need to call Raj. Tomorrow looks awful.",
  "I need to call Raj at 9 a.m. Tomorrow looks awful.",
]) {
  test(`skips action extraction for ${JSON.stringify(raw)}`, () => {
    assert.equal(extractImplicitAction(capture(raw)), undefined);
  });
}

for (const [raw, expected] of [
  ["Tomorrow morning I will call Raj.", "Call Raj in the morning."],
  ["I will call Raj tomorrow morning.", "Call Raj in the morning."],
  ["I must submit the application tomorrow before the 9am deadline.", "Submit the application before the 9am deadline."],
  ["Tomorrow morning I must call Maya.", "Call Maya in the morning."],
  ["Must call Maya tomorrow.", "Call Maya."],
  ["Promised Raj a call tomorrow morning.", "Call Raj in the morning."],
  ["I promised to pay the bill tomorrow.", "Pay the bill."],
  ["Told Priya I’d send the slides tomorrow morning.", "Send the slides in the morning."],
  ["I promised Ana-Maria I would book the room tomorrow at 9.30.", "Book the room at 9.30."],
  ["I'll email maya@example.com tomorrow.", "Email maya@example.com."],
  ["I'll pay $12.50 tomorrow.", "Pay $12.50."],
  ["I'll call Raj tomorrow at 9.30.", "Call Raj at 9.30."],
  ["I'll call Dr. Maya tomorrow.", "Call Dr. Maya."],
  ["I'll call Raj at 9 a.m. tomorrow.", "Call Raj at 9 a.m."],
  ["milk's gone again lol. I can grab some tomorrow", "Pick up milk."],
  ["milk's gone again lol. I can grab some on the way home tomorrow", "Pick up milk on the way home."],
  ["milk's gone again lol. I can grab some eggs tomorrow", "Grab some eggs."],
  ["milk's gone again lol. I can buy some milk tomorrow", "Buy some milk."],
]) {
  test("extracts " + expected + " from " + JSON.stringify(raw), () => {
    assert.equal(extractImplicitAction(capture(raw))?.text, expected);
  });
}

test("uses the first concrete commitment in a mixed note", () => {
  const thought = capture("ugh, completely exhausted. Tomorrow I’ll email Raj. I’ll also call Maya tomorrow.");
  const action = extractImplicitAction(thought);
  assert.equal(action?.text, "Email Raj.");
  assert.equal(action?.confidence, 0.95);
  assert.equal(extractImplicitAction({ ...thought, text: "Email Maya tmr" })?.id, action?.id);
});
