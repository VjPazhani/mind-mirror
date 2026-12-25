import { diaryDay, nextDiaryDay } from "./dates.ts";
import type { Category, ImplicitAction, Thought } from "./models.ts";

const health = /\b(?:bed at|bedtime|woke up|sleep|tired|fatigue|exhausted|wrecked|knee|headache|exercise|workout|run|gym|physio)\b/i;
const knowledge = /\b(?:learned|found out|clicked|article|tutorial|how does|reverse swing|that explains)\b/i;
const work = /\b(?:office|work|standup|meetings?|coworker|client|slides?|revised numbers|manager|deadline|laptop)\b/i;
const vent = /\b(?:ugh|awful|frustrated|annoyed|stressed|overwhelmed|hate|what did we even do)\b/i;
const wholesome = /\b(?:grateful|proud|laughed|laughing|grinned|made my day|small win|wholesome)\b/i;
// Someone set something aside for the writer. Require both the gift and its recipient.
const savedForMe = /\bsaved\s+(?:me\s+(?:a seat|a spot|the last\s+\w+)|(?:a seat|a spot|the last(?:\s+[\w'-]+){1,4})\s+for me)\b/i;
const unrealizedGesture = /\b(?:no one|nobody|never|not|wish|if|maybe)\b|n't\b/i;

const commitmentRules = [
  { cue: /\b(?:i'll|i will|i'm going to|i am going to|(?:i'm )?gonna|i plan to)\s+/i, confidence: 0.95 },
  { cue: /\b(?:i have to|(?:i )?(?:need to|gotta|must))\s+/i, confidence: 0.85 },
  { cue: /\b(?:i can|i could)\s+/i, confidence: 0.75 },
];
const nextDayCue = /\b(?:tomorrow|tmrw|tmr)\b(?!')/i;
const nextDayChange = /^(?:skip|cancel)\s+tomorrow's\b/i;
const uncertain = /\b(?:if|maybe|might|wish|hopefully|someday)\b|\b(?:not|day after) tomorrow\b/i;
const otherDay = /\b(?:today|tonight|yesterday|next week)\b(?!')/i;
const uncertainLeadIn = /\b(?:said|asked|told|pretend|wonder|don't think|not sure)\b/i;
const timingLeadIn = /^(?:tomorrow|tmrw|tmr)(?: (morning|afternoon|evening))?,?\s*$/i;
const concreteAction = /^(?:apologize to|ask|book|bring|buy|call|cancel|check|confirm|email|finish|follow up with|grab|message|pack|pay|pick up|ping|print|read|reply to|review|schedule|send|skip|submit|take|try|update|walk|water|write)\s+\S/i;
const vagueAction = /^(?:try (?:harder|to\b)|take (?:it easy|better care)|(?:finish|fix|check|update|review|do) (?:things|stuff|everything|something)$)/i;
// Require an object for handbacks: "return the book" is an errand; "return policy" can start an observation.
const returnErrand = /^(?:return|hand back)\s+(?:(?:it|them)\b|(?:a|an|the|my|your|his|her|our|their|this|that|these|those)\s+\S)/i;

function normalize(text: string): string {
  return text.trim().replace(/[‘’]/g, "'").replace(/[ \t]+/g, " ");
}

// Match internal punctuation before looking for clause boundaries.
const clauseTokens = new RegExp([
  /\b[\w%+-]+(?:\.[\w%+-]+)*@(?:[\w-]+\.)+[\w-]+/.source,
  /\b\d+(?:\.\d+)+/.source,
  /\b(?:[Mm](?:rs?|s)|[Dd]r|[Pp]rof|[Ss]t|[Vv]s)\.(?=[ \t]+\p{L})/u.source,
  /\b(?:[Ee]\.[Gg]|[Ii]\.[Ee])\./.source,
  // These abbreviations can also end a sentence. Keep the final period
  // inside the clause when a lowercase continuation or a comma follows.
  /\b(?:[AaPp]\.[Mm]|(?:[A-Z]\.)+[A-Z]|[Ee]tc)\b(?:\.(?=[ \t]+[a-z]|[,:]))?/.source,
  /([.!?;]+|[\r\n]+)/.source,
].join("|"), "gu");

function* splitClauses(text: string) {
  let start = 0;
  for (const token of text.matchAll(clauseTokens)) {
    const [, boundary] = token;
    if (!boundary) continue;
    const end = token.index + token[0].length;
    yield { clause: text.slice(start, end).trim(), start };
    start = end;
  }
  if (start < text.length) yield { clause: text.slice(start).trim(), start };
}

// Expand only promises at the start of a clause. A standalone "I'd" can be hypothetical.
function expandPromise(clause: string): string {
  const call = /^(?:i )?promised (?!me |myself )([\p{L}][\p{L}\p{M}'-]*) a call (?=(?:tomorrow|tmrw?|at|by|before|after)\b)/iu;
  const promise = /^(?:i )?(?:promised to|(?:told|promised) (?!me )[\p{L}][\p{L}\p{M}'-]* i(?:'d| would)) /iu;
  return clause.replace(call, "I'll call $1 ").replace(promise, "I'll ");
}

function findCommitment(text: string) {
  for (const { clause: original, start } of splitClauses(text)) {
    const clause = expandPromise(original);
    if (uncertain.test(clause) || otherDay.test(clause) || clause.endsWith("?")) {
      continue;
    }

    // The time cue and commitment must be in the same clause. Earlier notes
    // can provide context for the action's object, such as what to send.
    const intent = commitmentRules.find(({ cue }) => cue.test(clause));
    const cue = intent?.cue.exec(clause);
    const leadIn = cue ? clause.slice(0, cue.index) : "";
    const timing = timingLeadIn.exec(leadIn);
    if (cue && !/^i[' ]/i.test(cue[0]) && leadIn && !timing) {
      continue;
    }
    const actionClause = cue ? clause.slice(cue.index + cue[0].length) : clause;
    if (uncertainLeadIn.test(leadIn) || (!nextDayCue.test(clause) && !nextDayChange.test(actionClause))) {
      continue;
    }

    const phrase = actionClause
      .replace(/^(?:also|then|just)\s+/i, "")
      .replace(/\b(?:tomorrow|tmrw|tmr) (morning|afternoon|evening)\b/gi, "in the $1")
      .replace(/\b(?:tomorrow|tmrw|tmr)\b(?!')\s*,?\s*/gi, " ")
      .replace(/[.!;]+$/, "")
      .trim()
      .replace(/ +/g, " ");
    if ((!concreteAction.test(phrase) && !returnErrand.test(phrase)) || vagueAction.test(phrase)) {
      continue;
    }

    return {
      phrase,
      context: text.slice(0, start) + leadIn,
      confidence: intent?.confidence ?? 0.9,
      daypart: timing?.[1]?.toLowerCase(),
    };
  }
}

function describeAction(phrase: string, context: string): string {
  // Resolve references only when the note names the person, item, or activity.
  const errand = /^(?:grab|pick up|buy) some( on (?:my|the) way\b.*| in the (?:morning|afternoon|evening)| when I .+)?$/i.exec(phrase);
  const missingItem = /(?:^|[.!?]\s*)([\w -]+)'s (?:gone|out)\b/i.exec(context);
  if (errand && missingItem) {
    return "pick up " + missingItem[1].trim().toLowerCase() + (errand[1] ?? "");
  }

  const send = /^send (?:it|them)((?: when| after| before| in| at| over)\b.*)?$/i.exec(phrase);
  const reply = /\breply to ([\p{L}][\p{L}'-]*) about ([^.!?;]+)/iu.exec(context);
  if (send && reply) {
    return "send " + reply[1] + " " + reply[2].trim() + (send[1] ?? "");
  }

  const ownIt = /^(?:ping|message) (?:him|her|them)\b(.*?) and own it$/i.exec(phrase);
  const incident = /\bfor (snapping at) ([\p{L}][\p{L}'-]*)([^.!?;]*)/iu.exec(context);
  if (ownIt && incident) {
    return "message " + incident[2] + ownIt[1] + " and apologize for snapping" + incident[3].trimEnd();
  }

  const example = /^try the example\b(.*)/i.exec(phrase);
  const article = /\b(article on .+?) (?:finally )?clicked\b/i.exec(context);
  if (example && article) {
    return "try the example from the " + article[1] + example[1];
  }

  const replacement = /^skip tomorrow's (.+?) and (?:take|do) (.+?) instead$/i.exec(phrase);
  if (replacement) {
    return "replace the planned " + replacement[1] + " with " + replacement[2];
  }

  return phrase;
}

/** Choose the diary category independently of whether an action will be suggested. */
export function classifyThought(text: string): Category {
  const normalized = normalize(text);
  if (health.test(normalized)) return "Health";
  if (knowledge.test(normalized)) return "Knowledge";
  if (findCommitment(normalized)) return work.test(normalized) ? "Work" : "Action/Task";
  if (vent.test(normalized)) return "Vent/Negative Thought";
  if (wholesome.test(normalized)) return "Wholesome Moment";
  for (const { clause } of splitClauses(normalized)) {
    if (savedForMe.test(clause) && !unrealizedGesture.test(clause) && !clause.endsWith("?")) {
      return "Wholesome Moment";
    }
  }
  if (work.test(normalized)) return "Work";
  // General observations use the Knowledge category.
  return "Knowledge";
}

export function createThought(input: Pick<Thought, "id" | "workspaceId" | "text" | "capturedAt">): Thought {
  return { ...input, day: diaryDay(input.capturedAt), category: classifyThought(input.text) };
}

export function extractImplicitAction(thought: Thought): ImplicitAction | undefined {
  const commitment = findCommitment(normalize(thought.text));
  if (!commitment) return;

  const action = describeAction(commitment.phrase, commitment.context);
  const text = commitment.daypart ? action + " in the " + commitment.daypart : action;
  return {
    id: "action:" + thought.id,
    sourceThoughtId: thought.id,
    text: text[0].toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : "."),
    category: thought.category,
    targetDay: nextDiaryDay(thought.day),
    confidence: commitment.confidence,
    status: "pending",
  };
}
