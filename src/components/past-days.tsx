"use client";

import { useEffect, useState } from "react";
import { nextDiaryDay } from "../domain/dates.ts";
import type { DailyDigest, Thought } from "../domain/models.ts";
import { request } from "./diary-request.ts";
import { Reflection } from "./reflection.tsx";
import { ThoughtFeed } from "./thoughts.tsx";

interface SavedDay {
  thoughts: Thought[];
  digest: DailyDigest | null;
}

function SavedEntries({ day }: { day: string }) {
  const [entries, setEntries] = useState<SavedDay>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    request<SavedDay>(`/api/thoughts?workspace=personal&day=${day}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setEntries(result); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [day, attempt]);

  if (error) return <div className="space-y-3">
    <p role="alert" className="notice">Couldn’t load this day. Check your connection and try again.</p>
    <button type="button" className="control" onClick={() => {
      setError(false);
      setAttempt(attempt + 1);
    }}>Retry</button>
  </div>;
  if (!entries) return <p role="status">Loading this day…</p>;
  if (!entries.thoughts.length && !entries.digest) return <p role="status">No entries for this day.</p>;

  return <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-12">
    <ThoughtFeed thoughts={entries.thoughts} title="Saved thoughts" onDelete={async id => {
      setEntries(await request<SavedDay>("/api/thoughts/" + encodeURIComponent(id), { method: "DELETE" }));
    }} />
    <section className="min-w-0 border-t border-line pt-4 lg:border-0 lg:pt-0" aria-label="Saved reflection">
      <h2 className="heading mb-3">Saved reflection</h2>
      {entries.digest
        ? <Reflection digest={entries.digest} thoughts={entries.thoughts} />
        : <p className="text-subtle">No reflection was saved for this day.</p>}
    </section>
  </div>;
}

function previousDay(day: string) {
  // Work with the diary's calendar date without applying the browser's time zone.
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function PastDays({ today }: { today: string }) {
  const latest = previousDay(today);
  const [day, setDay] = useState(latest);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= "0001-01-01" && day <= latest;

  return <div className="wrap space-y-6 pt-5 sm:pt-8">
    <div className="space-y-3 border-b border-line pb-5">
      <h2 className="font-display text-3xl font-bold">Past days</h2>
      <p className="text-sm text-subtle">Read your saved thoughts, reflection and decisions.</p>
      <label className="block w-fit text-sm font-semibold">
        Diary date
        <input className="control mt-1 block max-w-full bg-surface" type="date"
          value={day} min="0001-01-01" max={latest} onChange={event => setDay(event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Browse adjacent dates">
        <button type="button" className="control" disabled={!valid || day === "0001-01-01"}
          onClick={() => setDay(previousDay(day))}>Previous day</button>
        <button type="button" className="control" disabled={!valid || day === latest}
          onClick={() => setDay(nextDiaryDay(day))}>Next day</button>
      </div>
    </div>
    {valid ? <SavedEntries key={day} day={day} />
      : <p role="status">Choose a date before today.</p>}
  </div>;
}
