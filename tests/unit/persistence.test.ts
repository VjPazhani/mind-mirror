import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { NextRequest } from "next/server.js";
import type { Thought } from "../../src/domain/models.ts";
import { sampleDay, sampleThoughts } from "../../src/fixtures/sample-day.ts";
import type { WorkspaceSession } from "../../src/server/mongodb.ts";

const stored: Thought[] = [];
const sessions: WorkspaceSession[] = [];

function matches<T extends object>(row: T, filter: Partial<T>) {
  return (Object.keys(filter) as (keyof T)[]).every((key) => row[key] === filter[key]);
}

type SeedWrite = {
  updateOne: { filter: Partial<Thought>; update: { $setOnInsert: Partial<Thought> }; upsert: boolean };
};

// Apply the filters and writes supplied by the repository, including its upsert flag.
const memoryCollections = {
  sessions: {
    insertOne(row: WorkspaceSession) { sessions.push({ ...row }); },
    findOne(filter: Partial<WorkspaceSession>) { return sessions.find((row) => matches(row, filter)) ?? null; },
  },
  thoughts: {
    insertOne(row: Thought) { stored.push({ ...row }); },
    find(filter: Partial<Thought>) {
      return { sort: () => ({ toArray: () => stored.filter((row) => matches(row, filter)) }) };
    },
    bulkWrite(writes: SeedWrite[]) {
      for (const { updateOne } of writes) {
        if (updateOne.upsert && !stored.some((row) => matches(row, updateOne.filter))) {
          stored.push({ ...updateOne.filter, ...updateOne.update.$setOnInsert } as Thought);
        }
      }
    },
  },
  digests: { findOne: () => null },
};
mock.module("../../src/server/mongodb.ts", { exports: { collections: async () => memoryCollections } });

const { GET: list, POST: save } = await import("../../src/app/api/thoughts/route.ts");
const { POST: seed } = await import("../../src/app/api/sample-day/route.ts");

function browser() {
  let cookie = "";
  return async function visit(handler: typeof list, path: string, method = "GET", text?: string) {
    const request = new NextRequest("https://diary.test" + path, {
      method,
      headers: { cookie, "content-type": "application/json" },
      body: text === undefined ? undefined : JSON.stringify({ text }),
    });
    const response = await handler(request);
    const issued = response.headers.get("set-cookie");
    if (issued) cookie = issued.split(";")[0];
    assert.equal(response.status, handler === save ? 201 : 200);
    return response.json();
  };
}

const personalPath = "/api/thoughts?day=" + sampleDay;
beforeEach(() => {
  stored.length = 0;
  sessions.length = 0;
  mock.timers.enable({ apis: ["Date"], now: Date.parse(sampleDay + "T08:00:00Z") });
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
