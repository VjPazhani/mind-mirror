"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { DailyDigest, ImplicitAction, Thought } from "../domain/models.ts";
import { Reflection } from "./reflection.tsx";

interface DiaryDay {
  day: string;
  thoughts: Thought[];
  digest: DailyDigest | null;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? "The diary is temporarily unavailable. Try again.");
  }
  return response.json();
}

let pendingDiary: Promise<DiaryDay> | undefined;

function loadPersonalDiary() {
  const load = () => request<DiaryDay>("/api/thoughts");
  // Serialize initial cookie creation across tabs where Web Locks are available.
  pendingDiary ??= Promise.resolve(navigator.locks ? navigator.locks.request("mind-mirror-diary", load) : load())
    .finally(() => { pendingDiary = undefined; });
  return pendingDiary;
}

const buttonClass = "min-h-11 rounded-lg px-4 py-2 font-medium disabled:opacity-50";

export function Diary() {
  const [personal, setPersonal] = useState<DiaryDay>();
  const [demo, setDemo] = useState<DiaryDay>();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    loadPersonalDiary()
      .then((day) => { if (active) setPersonal(day); })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : "Could not open your diary.");
      })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);

  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await operation();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const thought = await request<Thought>("/api/thoughts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: draft }),
      });
      setDraft("");
      if (personal?.day === thought.day) {
        setPersonal({ ...personal, thoughts: [...personal.thoughts, thought] });
      } else {
        setPersonal({ day: thought.day, thoughts: [thought], digest: null });
        setPersonal(await loadPersonalDiary());
      }
    });
  }

  const visible = demo ?? personal;
  const workspace = demo ? "demo" : "personal";
  const setDiary = demo ? setDemo : setPersonal;

  function reflect() {
    if (!visible) return;
    void run(async () => {
      const digest = await request<DailyDigest>("/api/digests?workspace=" + workspace, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day: visible.day }),
      });
      const knownIds = new Set(visible.thoughts.map(({ id }) => id));
      const current = Object.values(digest.moments).flat().some((id) => !knownIds.has(id))
        ? await request<DiaryDay>(`/api/thoughts?workspace=${workspace}&day=${visible.day}`)
        : visible;
      setDiary({ ...current, digest: current === visible ? digest : current.digest });
    });
  }

  async function decide(id: string, status: "approved" | "dismissed") {
    if (!visible?.digest) return;
    const action = await request<ImplicitAction>(
      `/api/digests/${visible.day}/actions/${encodeURIComponent(id)}?workspace=${workspace}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      },
    );
    setDiary((current) => current?.digest ? {
      ...current,
      digest: { ...current.digest, actions: current.digest.actions.map((entry) => entry.id === action.id ? action : entry) },
    } : current);
  }

  return (
    <div className="space-y-5" aria-busy={busy}>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {!personal && !error && <p role="status">Opening your diary…</p>}
      {!personal && error && (
        <button type="button" disabled={busy} className={buttonClass}
          onClick={() => void run(async () => setPersonal(await loadPersonalDiary()))}>
          Retry
        </button>
      )}
      {personal && !demo && (
        <form onSubmit={save} className="flex flex-col items-start gap-3">
          <label htmlFor="thought" className="font-medium">What’s on your mind?</label>
          <textarea id="thought" value={draft} onChange={(event) => setDraft(event.target.value)}
            disabled={busy} maxLength={5000} rows={4}
            className="w-full rounded-xl border border-stone-400 bg-white p-3" />
          <button disabled={busy || !draft.trim()} className={buttonClass + " bg-stone-900 text-white"}>
            Save thought
          </button>
        </form>
      )}
      {personal && (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} className={buttonClass + " border border-stone-400"}
            onClick={() => void run(async () => setDemo(await request<DiaryDay>("/api/sample-day", { method: "POST" })))}>
            Load Sample Messy Day
          </button>
          {demo && (
            <button type="button" disabled={busy} className={buttonClass}
              onClick={() => void run(async () => { setPersonal(await loadPersonalDiary()); setDemo(undefined); })}>
              Return to my diary
            </button>
          )}
        </div>
      )}
      {visible && (
        <section aria-labelledby="diary-heading">
          <h2 id="diary-heading" className="text-xl font-semibold">{demo ? "Sample day" : "Today’s thoughts"}</h2>
          {visible.thoughts.length === 0 && <p className="mt-2 text-stone-600">No thoughts yet.</p>}
          <ul className="mt-3 space-y-2">
            {visible.thoughts.map(({ id, text }) => (
              <li key={id} className="rounded-xl border border-stone-200 bg-white p-3 break-words whitespace-pre-wrap">
                {text}
              </li>
            ))}
          </ul>
        </section>
      )}
      {visible && (
        <button type="button" disabled={busy} className={buttonClass + " bg-stone-900 text-white"}
          onClick={reflect}>
          Reflect on {demo ? "sample day" : "today"}
        </button>
      )}
      {visible?.digest && (
        <Reflection key={visible.digest.id} digest={visible.digest} thoughts={visible.thoughts}
          busy={busy} onDecision={async (id, status) => {
            setBusy(true);
            try {
              await decide(id, status);
            } finally {
              setBusy(false);
            }
          }} />
      )}
    </div>
  );
}
