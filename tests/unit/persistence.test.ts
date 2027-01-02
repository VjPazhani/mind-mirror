import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { createHash } from "node:crypto";
import { NextRequest } from "next/server.js";
import { MongoServerError } from "mongodb";
import { OAuth2Client } from "google-auth-library";
import { nextDiaryDay } from "../../src/domain/dates.ts";
import type { Thought } from "../../src/domain/models.ts";
import { sampleDay, sampleThoughts } from "../../src/fixtures/sample-day.ts";
import type { GoogleSignIn, StoredDigest, StoredThought, WorkspaceSession } from "../../src/server/mongodb.ts";

const stored: StoredThought[] = [];
const sessions: WorkspaceSession[] = [];
const logins = new Map<string, WorkspaceSession & { expiresAt: Date }>();
const googleSignIns = new Map<string, GoogleSignIn>();
let digestRows: StoredDigest[] = [];
let afterThoughtSnapshot: (() => Promise<void>) | undefined;
let beforeDigestReplace: (() => Promise<void>) | undefined;

function matches<T extends object>(row: T, filter: Partial<T>) {
  return (Object.keys(filter) as (keyof T)[]).every((key) => {
    const value = filter[key];
    if (value && typeof value === "object" && "$ne" in value) return row[key] !== value.$ne;
    if (value && typeof value === "object" && "$exists" in value) return (key in row) === value.$exists;
    return row[key] === value;
  });
}

type SeedWrite = {
  updateOne: { filter: Partial<Thought>; update: { $setOnInsert: Partial<Thought> }; upsert: boolean };
};

// Apply the filters and writes supplied by the repository, including its upsert flag.
const memoryCollections = {
  sessions: {
    insertOne(row: WorkspaceSession) { sessions.push({ ...row }); },
    find() { return sessions; },
    findOne(filter: Partial<WorkspaceSession>) { return sessions.find((row) => matches(row, filter)) ?? null; },
    updateOne(filter: Partial<WorkspaceSession>, update: { $set: { googleSubject: string }; $unset: { accountKeyHash: string } }) {
      const row = sessions.find(s => matches(s, filter));
      if (row) {
        if (sessions.some(s => s.googleSubject === update.$set.googleSubject)) throw new MongoServerError({ code: 11000 });
        Object.assign(row, update.$set);
        delete row.accountKeyHash;
      }
      return { modifiedCount: row ? 1 : 0 };
    },
  },
  googleSignIns: {
    insertOne(row: GoogleSignIn) { googleSignIns.set(row._id, row); },
    findOne(filter: { _id: string; browserHash: string; expiresAt: { $gt: Date } }) {
      const row = googleSignIns.get(filter._id);
      return row && row.browserHash === filter.browserHash && row.expiresAt > filter.expiresAt.$gt ? row : null;
    },
    findOneAndDelete(filter: { _id: string; browserHash: string; expiresAt: { $gt: Date } }) {
      const row = this.findOne(filter);
      if (row) googleSignIns.delete(row._id);
      return row;
    },
    deleteOne(filter: { _id: string }) { googleSignIns.delete(filter._id); },
  },
  accountSessions: {
    insertOne(row: WorkspaceSession & { expiresAt: Date }) { logins.set(row._id, row); },
    findOne(filter: { _id: string; expiresAt: { $gt: Date } }) {
      const row = logins.get(filter._id);
      return row && row.expiresAt > filter.expiresAt.$gt ? row : null;
    },
    deleteOne(filter: { _id: string }) { logins.delete(filter._id); },
  },
  thoughts: {
    findOneAndUpdate(filter: Partial<StoredThought>, update: { $setOnInsert?: Partial<Thought>; $set?: Partial<StoredThought> }) {
      const existing = stored.find(row => matches(row, filter));
      if (existing) {
        if (update.$set) Object.assign(existing, update.$set);
        return { ...existing };
      }
      if (!update.$setOnInsert) return null;
      const row = { ...filter, ...update.$setOnInsert } as Thought;
      stored.push(row);
      return row;
    },
    insertOne(row: Thought) { stored.push({ ...row }); },
    findOne(filter: Partial<Thought>) { return stored.find((row) => matches(row, filter)) ?? null; },
    find(filter: Partial<StoredThought> | { workspaceId: string; id: { $in: string[] }; deleted?: { $ne: boolean } }) {
      const ids = filter.id;
      if (typeof ids === "object") {
        return { toArray: () => stored.filter(row => row.workspaceId === filter.workspaceId && ids.$in.includes(row.id) && !row.deleted) };
      }
      return { sort: () => ({ toArray: async () => {
        const snapshot = stored.filter((row) => matches(row, filter as Partial<StoredThought>)).map(row => ({ ...row }));
        const overlap = afterThoughtSnapshot;
        afterThoughtSnapshot = undefined;
        await overlap?.();
        return snapshot;
      } }) };
    },
    bulkWrite(writes: SeedWrite[]) {
      for (const { updateOne } of writes) {
        if (updateOne.upsert && !stored.some((row) => matches(row, updateOne.filter))) {
          stored.push({ ...updateOne.filter, ...updateOne.update.$setOnInsert } as Thought);
        }
      }
    },
  },
  digests: {
    find({ workspaceId, day }: { workspaceId: string; day: { $lt: string } }) {
      return { sort: () => ({ toArray: () => digestRows
        .filter(row => row.workspaceId === workspaceId && row.day < day.$lt)
        .sort((a, b) => b.day.localeCompare(a.day)) }) };
    },
    findOne(filter: Partial<StoredDigest>, options?: { projection: Record<string, number> }) {
      const found = digestRows.find((row) => matches(row, filter));
      if (!found) return null;
      const result = structuredClone(found);
      if (options?.projection.version === 0) delete result.version;
      if (options?.projection.previousDecisions === 0) delete result.previousDecisions;
      if (options?.projection.momentCorrections === 0) delete result.momentCorrections;
      return result;
    },
    insertOne(row: StoredDigest) {
      if (digestRows.some(entry => entry.workspaceId === row.workspaceId && entry.day === row.day)) {
        throw new MongoServerError({ code: 11000, message: "Duplicate digest" });
      }
      digestRows.push(structuredClone(row));
    },
    updateOne(filter: Partial<StoredDigest>, update: {
      $set: Pick<StoredDigest, "moments" | "momentCorrections">;
      $inc: { version: number };
    }) {
      const found = digestRows.find(row => matches(row, filter));
      if (!found) return { matchedCount: 0 };
      Object.assign(found, structuredClone(update.$set), { version: (found.version ?? 0) + update.$inc.version });
      return { matchedCount: 1 };
    },
    async replaceOne(filter: Partial<StoredDigest>, row: StoredDigest) {
      const overlap = beforeDigestReplace;
      beforeDigestReplace = undefined;
      await overlap?.();
      const index = digestRows.findIndex((entry) => matches(entry, filter));
      if (index < 0) return { matchedCount: 0 };
      digestRows[index] = structuredClone(row);
      return { matchedCount: 1 };
    },
    findOneAndUpdate(
      { "actions.id": id, ...filter }: Partial<StoredDigest> & { "actions.id": string },
      update: { $set: { "actions.$.status": StoredDigest["actions"][number]["status"] }; $inc: { version: number } },
    ) {
      const found = digestRows.find((row) => matches(row, filter) && row.actions.some((action) => action.id === id));
      if (!found) return null;
      for (const action of found.actions) {
        if (action.id === id) action.status = update.$set["actions.$.status"];
      }
      found.version = (found.version ?? 0) + update.$inc.version;
      return structuredClone(found);
    },
  },
};
mock.module("../../src/server/mongodb.ts", {
  exports: { collections: async () => memoryCollections, liveThought: { deleted: { $ne: true } } },
});

const { GET: list, POST: save } = await import("../../src/app/api/thoughts/route.ts");
const { DELETE: remove } = await import("../../src/app/api/thoughts/[id]/route.ts");
const { POST: seed } = await import("../../src/app/api/sample-day/route.ts");
const { POST: account } = await import("../../src/app/api/account/route.ts");
const { POST: regenerate } = await import("../../src/app/api/digests/route.ts");
const { PATCH: decide } = await import("../../src/app/api/digests/[day]/actions/[id]/route.ts");
const { PATCH: correct } = await import("../../src/app/api/digests/[day]/moments/[id]/route.ts");
const { GET: morning, PATCH: followUp } = await import("../../src/app/api/morning/route.ts");
const { runNightlyDigests } = await import("../../src/server/nightly-digests.ts");

function browser() {
  const cookies = new Map<string, string>();
  return async function visit(handler: typeof list, path: string, method = "GET", body?: string | object, expected = handler === save ? 201 : 200) {
    const request = new NextRequest("https://diary.test" + path, {
      method,
      headers: { cookie: [...cookies.values()].join("; "), "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(typeof body === "string" ? { text: body } : body),
    });
    const response = await handler(request);
    const issued = response.headers.get("set-cookie");
    if (issued) cookies.set(issued.split("=")[0], issued.split(";")[0]);
    assert.equal(response.status, expected);
    return response.json();
  };
}

const personalPath = "/api/thoughts?day=" + sampleDay;

function deleteRoute(id: string): typeof list {
  return request => remove(request, { params: Promise.resolve({ id }) });
}

test("deletion scrubs the thought and approved action, stays scoped, and survives an offline retry", async () => {
  const a = browser();
  const b = browser();
  const { workspaceId } = await a(list, personalPath);
  await b(list, personalPath);
  const payload = { workspaceId, id: "3029946c-31df-4029-88b7-8d9d18751614",
    text: "I'll call Mo tomorrow.", capturedAt: sampleDay + "T08:00:00.000Z" };
  await a(save, "/api/thoughts", "POST", payload);
  const keep = await a(save, "/api/thoughts", "POST", "I'll pay the bill tomorrow.");
  const digest = await a(regenerate, "/api/digests", "POST", { day: sampleDay });
  const action = digest.actions.find((entry: { sourceThoughtId: string }) => entry.sourceThoughtId === payload.id);
  await changeDecision(a, action.id, "approved");
  digestRows[0].previousDecisions = [{ id: action.id, status: "approved" }];
  const path = "/api/thoughts/" + payload.id;
  await b(deleteRoute(payload.id), path, "DELETE", undefined, 404);
  const removed = await a(deleteRoute(payload.id), path, "DELETE");
  assert.deepEqual(removed.thoughts.map((entry: Thought) => entry.id), [keep.id]);
  assert.deepEqual(removed.digest.actions.map((entry: { sourceThoughtId: string }) => entry.sourceThoughtId), [keep.id]);
  assert.equal(Object.values(removed.digest.moments).flat().includes(payload.id), false);
  assert.deepEqual(digestRows[0].previousDecisions, []);
  const retry = await a(save, "/api/thoughts", "POST", payload);
  assert.equal(retry.deleted, true);
  assert.equal(retry.text, "");
  await a(deleteRoute(payload.id), path, "DELETE");
  await a(regenerate, "/api/digests", "POST", { day: sampleDay });
  assert.deepEqual((await a(list, personalPath)).thoughts.map((entry: Thought) => entry.id), [keep.id]);
});

test("deletion invalidates an overlapping first reflection", async () => {
  const a = browser();
  await a(list, personalPath);
  const note = await a(save, "/api/thoughts", "POST", "I'll call Mo tomorrow.");
  afterThoughtSnapshot = async () => {
    const result = await a(deleteRoute(note.id), "/api/thoughts/" + note.id, "DELETE");
    assert.equal(result.digest, null);
  };
  const result = await a(regenerate, "/api/digests", "POST", { day: sampleDay });
  assert.deepEqual(result.moments, {});
  assert.deepEqual(result.actions, []);
});
test("retrying an offline save after midnight keeps one thought on its capture day in its original diary", async () => {
  const a = browser();
  const b = browser();
  const { workspaceId } = await a(list, personalPath);
  await b(list, personalPath);
  const payload = { workspaceId, id: "3029946c-31df-4029-88b7-8d9d18751614", text: "Last bus home",
    capturedAt: sampleDay + "T18:29:00.000Z" };
  mock.timers.setTime(Date.parse(sampleDay + "T18:31:00.000Z"));
  await b(save, "/api/thoughts", "POST", payload, 409);
  await Promise.all([a(save, "/api/thoughts", "POST", payload), a(save, "/api/thoughts", "POST", payload)]);
  const diary = await a(list, personalPath);
  assert.deepEqual(diary.thoughts.map((t: Thought) => [t.id, t.text, t.capturedAt]),
    [[payload.id, payload.text, payload.capturedAt]]);
  assert.equal(stored.length, 1);
});
beforeEach(() => {
  logins.clear();
  googleSignIns.clear();
  stored.length = 0;
  sessions.length = 0;
  digestRows = [];
  afterThoughtSnapshot = undefined;
  beforeDigestReplace = undefined;
  mock.timers.enable({ apis: ["Date"], now: Date.parse(sampleDay + "T08:00:00Z") });
});

async function changeDecision(visit: ReturnType<typeof browser>, id: string, status: "approved" | "dismissed", expected = 200, workspace = "personal") {
  const params = Promise.resolve({ day: sampleDay, id });
  return visit((request) => decide(request, { params }),
    `/api/digests/${sampleDay}/actions/${encodeURIComponent(id)}?workspace=${workspace}`, "PATCH", { status }, expected);
}

const tomorrow = nextDiaryDay(sampleDay);
test("Google migration and second-browser sign-in preserve the diary and restore guest mode on sign out", async t => {
  const first = browser();
  const second = browser();
  const key = "mm_" + "f0".repeat(32);
  const subject = "test-google-subject";
  let nonce: string | null = null;
  t.mock.method(OAuth2Client.prototype, "getToken", async (options: { code: string; codeVerifier: string }) => {
    assert.equal(options.code, "google-code");
    assert.ok(options.codeVerifier.length >= 43);
    return { tokens: { id_token: "verified-by-test-provider" } };
  });
  t.mock.method(OAuth2Client.prototype, "verifyIdToken", async (options: { idToken: string; audience: string }) => {
    assert.equal(options.audience, "test-client");
    assert.equal(options.idToken, "verified-by-test-provider");
    return { getPayload: () => ({ sub: subject, nonce }) };
  });
  const vars = { GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", SIGN_IN_ORIGIN: "https://diary.test" };
  const previous = Object.fromEntries(Object.keys(vars).map(name => [name, process.env[name]]));
  Object.assign(process.env, vars);
  t.after(() => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  const call = (visit: ReturnType<typeof browser>, body: object, status = 200) =>
    visit(account, "/api/account", "POST", body, status);
  async function startFlow(visit: ReturnType<typeof browser>, body: object) {
    const response = await call(visit, body);
    const url = new URL(response.url);
    assert.equal(url.origin, "https://accounts.google.com");
    assert.equal(url.searchParams.get("redirect_uri"), "https://diary.test/account/confirm");
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    nonce = url.searchParams.get("nonce");
    assert.ok(nonce);
    return { operation: "confirm", code: "google-code", state: url.searchParams.get("state") };
  }

  const { workspaceId } = await first(list, personalPath);
  const actions = await approveForTomorrow(first, ["I'll return my borrowed book tomorrow.", "I'll call Mo tomorrow."]);
  await changeDecision(first, actions[1].id, "dismissed");
  const original = await first(list, personalPath);
  sessions[0].accountKeyHash = createHash("sha256").update(key).digest("hex");
  const other = await second(list, personalPath);
  await second(save, "/api/thoughts", "POST", "My separate guest note");

  const migration = await startFlow(first, { operation: "migrate", key });
  await call(second, migration, 400);
  await call(first, migration);
  await call(first, migration, 400);
  assert.equal(sessions[0].accountKeyHash, undefined);
  assert.equal(sessions[0].googleSubject, subject);
  await call(first, { operation: "migrate", key }, 401);

  const signIn = await startFlow(second, { operation: "signIn" });
  await call(second, signIn);
  assert.deepEqual(await second(list, personalPath), { ...original, signedIn: true });
  await call(second, { operation: "signOut" });
  const restored = await second(list, personalPath);
  assert.equal(restored.workspaceId, other.workspaceId);
  assert.equal(restored.thoughts[0].text, "My separate guest note");
  assert.equal((await first(list, personalPath)).signedIn, true);
  await call(first, { operation: "signOut" });
  assert.notEqual((await first(list, personalPath)).workspaceId, workspaceId);

  const duplicate = await startFlow(second, { operation: "link", workspaceId: other.workspaceId });
  await call(second, duplicate, 409);
  assert.equal((await second(list, personalPath)).workspaceId, other.workspaceId);

  const wrongNonce = await startFlow(second, { operation: "signIn" });
  nonce = "different";
  await call(second, wrongNonce, 400);
  const expired = await startFlow(second, { operation: "signIn" });
  mock.timers.setTime(Date.now() + 11 * 60 * 1000);
  await call(second, expired, 400);
});
const morningPath = "/api/morning";

async function approveForTomorrow(visit: ReturnType<typeof browser>, notes: string[]) {
  await visit(list, personalPath);
  for (const note of notes) await visit(save, "/api/thoughts", "POST", note);
  const digest: StoredDigest = await visit(regenerate, "/api/digests", "POST", { day: sampleDay });
  assert.equal(digest.actions.length, notes.length);
  for (const action of digest.actions) await changeDecision(visit, action.id, "approved");
  return digest.actions;
}

test("the morning list crosses Kolkata midnight, keeps the quote and carries only unfinished work", async () => {
  const visit = browser();
  const notes = ["I'll call Maya tomorrow.", "I'll pay the bill tomorrow.", "I'll buy milk tomorrow."];
  const [call, pay, milk] = await approveForTomorrow(visit, notes);
  mock.timers.setTime(Date.parse(sampleDay + "T18:29:59Z"));
  assert.deepEqual((await visit(morning, morningPath)).actions, []);
  mock.timers.setTime(Date.parse(sampleDay + "T18:30:00Z"));
  const initial = await visit(morning, morningPath);
  assert.equal(initial.day, tomorrow);
  assert.deepEqual(initial.actions.map((task: { quote: string }) => task.quote), notes);

  const done = { day: tomorrow, sourceDay: sampleDay, id: call.id, status: "done" };
  const postpone = { ...done, id: pay.id, status: "postponed" };
  await visit(followUp, morningPath, "PATCH", done);
  await visit(followUp, morningPath, "PATCH", postpone);
  await visit(followUp, morningPath, "PATCH", postpone);
  await visit(followUp, morningPath, "PATCH", { ...done, status: "postponed" }, 409);
  await visit(regenerate, "/api/digests", "POST", { day: sampleDay });
  const reloaded = await visit(morning, morningPath);
  assert.deepEqual(reloaded.actions.map((task: { state: string }) => task.state), ["done", "postponed", "open"]);
  assert.ok(digestRows[0].actions.every(action => action.status === "approved"));

  mock.timers.setTime(Date.parse(tomorrow + "T18:30:00Z"));
  await visit(followUp, morningPath, "PATCH", postpone, 409);
  const next = await visit(morning, morningPath);
  assert.deepEqual(next.actions.map((task: { id: string; state: string }) => [task.id, task.state]),
    [[pay.id, "open"], [milk.id, "open"]]);
  assert.equal(digestRows.length, 1);
  assert.equal(stored.length, 3);
});

test("morning actions exclude other diaries, demo, pending, dismissed and future commitments", async () => {
  const a = browser();
  const b = browser();
  await b(morning, morningPath, "GET", undefined, 401);
  await b(list, personalPath);
  const [first, second] = await approveForTomorrow(a, ["I'll message Raj tomorrow.", "I'll email Nina tomorrow."]);
  await changeDecision(a, second.id, "dismissed");
  await a(save, "/api/thoughts", "POST", "I'll buy tea tomorrow.");
  const digest = await a(regenerate, "/api/digests", "POST", { day: sampleDay });
  await a(seed, "/api/sample-day", "POST");
  const demo = await a(regenerate, "/api/digests?workspace=demo", "POST", { day: sampleDay });
  await changeDecision(a, demo.actions[0].id, "approved", 200, "demo");
  const done = { id: first.id, day: tomorrow, sourceDay: sampleDay, status: "done" };
  await a(followUp, morningPath, "PATCH", { ...done, day: sampleDay }, 404);
  mock.timers.setTime(Date.parse(tomorrow + "T06:00:00Z"));
  assert.deepEqual((await b(morning, morningPath)).actions, []);
  await b(followUp, morningPath, "PATCH", done, 404);
  await a(followUp, morningPath + "?workspace=demo", "PATCH", done, 400);
  for (const id of [second.id, digest.actions[2].id, demo.actions[0].id]) {
    await a(followUp, morningPath, "PATCH", { ...done, id }, 404);
  }
  await a(followUp, morningPath, "PATCH", { ...done, status: "approved" }, 400);
  await a(followUp, morningPath, "PATCH", { ...done, sourceDay: "invalid" }, 400);
  const result = await a(morning, morningPath);
  assert.equal(result.actions.length, 1);
  assert.equal(result.actions[0].id, first.id);
  assert.equal(result.actions[0].state, "open");
});

test("a competing Done survives an overlapping nightly regeneration and a stale Postpone", async () => {
  const visit = browser();
  const [action] = await approveForTomorrow(visit, ["I'll book the tickets tomorrow."]);
  mock.timers.setTime(Date.parse(tomorrow + "T01:00:00Z"));
  const done = { id: action.id, sourceDay: sampleDay, day: tomorrow, status: "done" };
  beforeDigestReplace = async () => {
    await visit(followUp, morningPath, "PATCH", done);
  };
  await runNightlyDigests(tomorrow + "T01:00:00Z");
  await visit(followUp, morningPath, "PATCH", { ...done, status: "postponed" }, 409);
  assert.equal((await visit(morning, morningPath)).actions[0].state, "done");
});

test("approvals displaced from the top three remain actionable, including legacy saved decisions", async () => {
  const visit = browser();
  const [old] = await approveForTomorrow(visit, ["I could bring lunch tomorrow."]);
  for (const name of ["Mo", "Jo", "Raj"]) await visit(save, "/api/thoughts", "POST", "I'll call " + name + " tomorrow.");
  await visit(regenerate, "/api/digests", "POST", { day: sampleDay });
  assert.equal(digestRows[0].previousDecisions?.[0].id, old.id);
  digestRows[0].previousDecisions = [{ id: old.id, status: "approved" }];
  mock.timers.setTime(Date.parse(tomorrow + "T01:00:00Z"));
  const result = await visit(morning, morningPath);
  assert.equal(result.actions[0].text, old.text);
  await visit(followUp, morningPath, "PATCH", { id: old.id, sourceDay: sampleDay, day: tomorrow, status: "done" });
  await visit(regenerate, "/api/digests", "POST", { day: sampleDay });
  assert.equal((await visit(morning, morningPath)).actions[0].state, "done");
});

test("nightly digest targets the previous Kolkata day and preserves decisions on retry", async () => {
  const a = browser();
  await a(list, personalPath);
  await a(save, "/api/thoughts", "POST", "I'll call Maya tomorrow.");
  await a(save, "/api/thoughts", "POST", "I'll pay the bill tomorrow.");
  await a(seed, "/api/sample-day", "POST");
  await browser()(list, personalPath);
  const runStartedAt = sampleDay + "T18:45:00Z";
  mock.timers.setTime(Date.parse(runStartedAt));
  await a(save, "/api/thoughts", "POST", "I'll call Raj tomorrow.");

  assert.deepEqual(await runNightlyDigests(runStartedAt), { day: sampleDay, processed: 1 });
  assert.equal(digestRows.length, 1);
  const [initial] = digestRows;
  assert.equal(initial.workspaceId, sessions[0].personal);
  assert.equal(initial.actions.length, 2);
  await changeDecision(a, initial.actions[0].id, "approved");
  await changeDecision(a, initial.actions[1].id, "dismissed");

  mock.timers.setTime(Date.parse(runStartedAt) + 24 * 60 * 60 * 1000);
  assert.deepEqual(await runNightlyDigests(runStartedAt), { day: sampleDay, processed: 1 });
  assert.equal(digestRows.length, 1);
  assert.equal(digestRows[0].id, initial.id);
  assert.deepEqual(digestRows[0].actions, [
    { ...initial.actions[0], status: "approved" },
    { ...initial.actions[1], status: "dismissed" },
  ]);
});

test("a category correction survives overlapping regeneration and stays in the original workspace", async () => {
  const a = browser();
  const b = browser();
  await a(list, personalPath);
  await b(list, personalPath);
  const note = await a(save, "/api/thoughts", "POST", "The sky looked different on the walk home.");
  await a(regenerate, "/api/digests", "POST", { day: sampleDay });
  const path = `/api/digests/${sampleDay}/moments/${note.id}`;
  const handler: typeof list = request => correct(request, { params: Promise.resolve({ day: sampleDay, id: note.id }) });
  await b(handler, path, "PATCH", { category: "Wholesome Moment" }, 404);
  beforeDigestReplace = async () => {
    assert.deepEqual(await a(handler, path, "PATCH", { category: "Wholesome Moment" }),
      { "Wholesome Moment": [note.id] });
  };
  const regenerated = await a(regenerate, "/api/digests", "POST", { day: sampleDay });
  assert.deepEqual(regenerated.moments, { "Wholesome Moment": [note.id] });
  assert.deepEqual((await a(list, personalPath)).digest, regenerated);
  assert.equal((await b(list, personalPath)).digest, null);
});

test("approved and dismissed actions survive regeneration and diary reload", async () => {
  const a = browser();
  await a(list, personalPath);
  await a(save, "/api/thoughts", "POST", "I'll call Maya tomorrow.");
  await a(save, "/api/thoughts", "POST", "I'll pay the bill tomorrow.");
  const first = await a(regenerate, "/api/digests", "POST", { day: sampleDay });
  const [approve, dismiss] = first.actions;
  assert.equal(first.actions.length, 2);
  assert.equal((await changeDecision(a, approve.id, "approved")).status, "approved");
  assert.equal((await changeDecision(a, dismiss.id, "dismissed")).status, "dismissed");
  const regenerated = await a(regenerate, "/api/digests", "POST", { day: sampleDay });
  assert.deepEqual(regenerated.actions, [
    { ...approve, status: "approved" },
    { ...dismiss, status: "dismissed" },
  ]);
  assert.deepEqual((await a(list, personalPath)).digest, regenerated);
});

test("regeneration retries after an overlapping decision and keeps the decision", async () => {
  const a = browser();
  await a(list, personalPath);
  await a(save, "/api/thoughts", "POST", "I'll call Maya tomorrow.");
  const first = await a(regenerate, "/api/digests", "POST", { day: sampleDay });
  const id = first.actions[0].id;
  beforeDigestReplace = async () => {
    assert.equal((await changeDecision(a, id, "dismissed")).status, "dismissed");
  };
  const regenerated = await a(regenerate, "/api/digests", "POST", { day: sampleDay });
  assert.equal(regenerated.actions[0].status, "dismissed");
  assert.deepEqual((await a(list, personalPath)).digest, regenerated);
});

test("older regeneration retains moments and actions already reflected by another tab", async () => {
  const visit = browser();
  const reflect = () => visit(regenerate, "/api/digests", "POST", { day: sampleDay });
  await visit(list, personalPath);
  const first = await visit(save, "/api/thoughts", "POST", "I'll call Maya tomorrow.");
  await reflect();

  const expectedIds = [first.id];
  afterThoughtSnapshot = async () => {
    const second = await visit(save, "/api/thoughts", "POST", "I'll pay the bill tomorrow.");
    expectedIds.push(second.id);
    const newer = await reflect();
    assert.deepEqual(newer.moments["Action/Task"], expectedIds);
  };

  const older = await reflect();
  const reloaded = (await visit(list, personalPath)).digest;
  assert.equal(expectedIds.length, 2);
  for (const digest of [older, reloaded]) {
    assert.deepEqual(digest.moments["Action/Task"], expectedIds);
    assert.deepEqual(digest.actions.map((a: StoredDigest["actions"][number]) => a.sourceThoughtId), expectedIds);
  }
});

test("another browser and the personal diary cannot change a demo action", async () => {
  const a = browser();
  const b = browser();
  await a(list, personalPath);
  await b(list, personalPath);
  await a(seed, "/api/sample-day", "POST");
  const demo = await a(regenerate, "/api/digests?workspace=demo", "POST", { day: sampleDay });
  const id = demo.actions[0].id;
  await changeDecision(a, id, "approved", 404);
  await changeDecision(b, id, "dismissed", 404, "demo");
  assert.deepEqual((await a(list, personalPath + "&workspace=demo")).digest, demo);
});
afterEach(() => mock.timers.reset());

test("returning browser reuses its personal diary and a fresh browser gets another", async () => {
  const a = browser();
  const b = browser();
  await a(list, personalPath);
  const first = await a(save, "/api/thoughts", "POST", "First entry");
  await a(list, personalPath);
  const returning = await a(save, "/api/thoughts", "POST", "Back again");
  await b(list, personalPath);
  const separate = await b(save, "/api/thoughts", "POST", "My own diary");
  assert.equal(returning.workspaceId, first.workspaceId);
  assert.notEqual(separate.workspaceId, first.workspaceId);
  assert.equal(sessions.length, 2);
});

test("a captured thought is visible only in its browser's same-day list", async () => {
  const a = browser();
  const b = browser();
  await a(list, personalPath);
  await b(list, personalPath);
  const saved = await a(save, "/api/thoughts", "POST", "A only");
  assert.equal(saved.text, "A only");
  assert.deepEqual(stored, [saved]);
  assert.deepEqual((await a(list, personalPath)).thoughts, [saved]);
  assert.deepEqual((await b(list, personalPath)).thoughts, []);
});

test("two sample loads keep ten stored demo entries and preserve the personal diary", async () => {
  const a = browser();
  await a(list, personalPath);
  const original = await a(save, "/api/thoughts", "POST", "Personal entry");
  const first = await a(seed, "/api/sample-day", "POST");
  const second = await a(seed, "/api/sample-day", "POST");
  assert.equal(first.day, sampleDay);
  assert.equal(first.thoughts.length, 10);
  const entries: Thought[] = first.thoughts;
  assert.equal(new Set(entries.map((row) => row.id)).size, 10);
  assert.deepEqual(entries.map((row) => row.text), sampleThoughts.map((row) => row.text));
  assert.deepEqual(second, first);
  assert.notEqual(sessions[0].demo, original.workspaceId);
  assert.ok(entries.every((row) => row.workspaceId === sessions[0].demo));
  assert.deepEqual(stored, [original, ...entries]);
  assert.deepEqual((await a(list, personalPath)).thoughts, [original]);
});
