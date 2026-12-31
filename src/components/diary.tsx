"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { diaryDay } from "../domain/dates.ts";
import type { Category, DailyDigest, ImplicitAction, Thought } from "../domain/models.ts";
import { request } from "./diary-request.ts";
import { DayBanner, Wordmark } from "./journal-header.tsx";
import { MorningDashboard } from "./morning-dashboard.tsx";
import { PastDays } from "./past-days.tsx";
import { DiaryAccount } from "./diary-account.tsx";
import { Reflection } from "./reflection.tsx";
import { Composer, SamplePreview, ThoughtFeed } from "./thoughts.tsx";
import { ThemePicker, useJournalTheme } from "./theme-picker.tsx";
import { diaryKey, pendingNotes, queueNote, syncNotes } from "../../public/offline-queue.js";

interface DiaryDay {
  signedIn?: boolean;
  workspaceId: string;
  day: string;
  thoughts: Thought[];
  digest: DailyDigest | null;
}

let pendingDiary: Promise<DiaryDay> | undefined;

function loadPersonalDiary() {
  const load = () => request<DiaryDay>("/api/thoughts");
  // Serialize initial cookie creation across tabs where Web Locks are available.
  pendingDiary ??= Promise.resolve(navigator.locks ? navigator.locks.request("mind-mirror-diary", load) : load())
    .finally(() => { pendingDiary = undefined; });
  return pendingDiary;
}

type Operation = "open" | "sample" | "return" | "save" | "reflect" | "decide" | "categorize" | "delete";

export function Diary() {
  const appearance = useJournalTheme();
  const [personal, setPersonal] = useState<DiaryDay>();
  const [demo, setDemo] = useState<DiaryDay>();
  const [draft, setDraft] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [view, setView] = useState<"Thoughts" | "Reflection">("Thoughts");
  const [pending, setPending] = useState<Operation>();
  const [error, setError] = useState("");
  const [queued, setQueued] = useState<{ id: string; text: string }[]>([]);
  const [syncNotice, setSyncNotice] = useState("");
  const removed = useRef(new Set<string>());
  const personalId = personal?.workspaceId;
  const personalDay = personal?.day;
  const busy = !!pending || (!personal && !error);

  useEffect(() => {
    let active = true;
    loadPersonalDiary()
      .then((day) => { if (active) setPersonal(day); })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : "Could not open your diary.");
      });
    return () => { active = false; };
  }, []);

  // A diary left open overnight should show the new day without losing an unsaved draft.
  useEffect(() => {
    if (!personalDay || demo || busy) return;
    let active = true;
    const checkDay = async () => {
      if (document.hidden || !navigator.onLine || diaryDay(new Date().toISOString()) <= personalDay) return;
      try {
        const diary = await loadPersonalDiary();
        if (active && diary.day !== personalDay) {
          setPersonal(diary);
          setView("Thoughts");
        }
      } catch {
        // Keep the current diary available for offline capture and retry on the next tick.
      }
    };
    const timer = window.setInterval(checkDay, 30_000);
    document.addEventListener("visibilitychange", checkDay);
    window.addEventListener("online", checkDay);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", checkDay);
      window.removeEventListener("online", checkDay);
    };
  }, [personalDay, demo, busy]);

  useEffect(() => {
    if (!personalId) return;
    const workspaceId = personalId;
    let active = true;
    let running = false;
    async function refresh() {
      try {
        localStorage.setItem(diaryKey, workspaceId);
        const notes = pendingNotes(workspaceId);
        setQueued(notes);
        if (running || !navigator.onLine || !notes.length) return;
        running = true;
        try {
          await syncNotes(workspaceId);
          const diary = await loadPersonalDiary();
          if (active) {
            const thoughts = diary.thoughts.filter(thought => !removed.current.has(thought.id));
            setPersonal(current => current?.workspaceId === diary.workspaceId && current.day === diary.day
              ? { ...current, thoughts }
              : diary);
            setQueued(pendingNotes(workspaceId));
            setSyncNotice("Synced");
          }
        } finally {
          running = false;
        }
      } catch {
        if (active) setSyncNotice("Could not sync. Check your connection and device storage.");
      }
    }
    void refresh();
    window.addEventListener("online", refresh);
    function storageChanged(event: StorageEvent) {
      if (event.key === "mind-mirror:account-change") window.location.reload();
      else if (event.key !== diaryKey) void refresh();
    }
    window.addEventListener("storage", storageChanged);
    window.addEventListener("diary-queued", refresh);
    const timer = window.setInterval(refresh, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("storage", storageChanged);
      window.removeEventListener("diary-queued", refresh);
    };
  }, [personalId]);

  async function run(name: Operation, operation: () => Promise<void>) {
    setPending(name);
    setError("");
    try {
      await operation();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Something went wrong. Try again.");
    } finally {
      setPending(undefined);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run("save", async () => {
      if (!personalId) throw new Error("Open your diary before saving.");
      queueNote(personalId, draft);
      setDraft("");
      setSyncNotice("");
      window.dispatchEvent(new Event("diary-queued"));
    });
  }

  const visible = demo ?? personal;
  const workspace = demo ? "demo" : "personal";
  const setDiary = demo ? setDemo : setPersonal;
  const hasNotes = !!visible?.thoughts.length;
  const reflecting = view === "Reflection";
  const needsRefresh = visible?.digest && Object.values(visible.digest.moments).flat().length < visible.thoughts.length;

  function loadSample() {
    void run("sample", async () => {
      setDemo(await request<DiaryDay>("/api/sample-day", { method: "POST" }));
      setView("Thoughts");
      window.scrollTo(0, 0);
    });
  }

  function returnToDiary() {
    void run("return", async () => {
      setPersonal(await loadPersonalDiary());
      setDemo(undefined);
      setView("Thoughts");
      window.scrollTo(0, 0);
    });
  }

  function reflect() {
    if (!visible) return;
    void run("reflect", async () => {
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
      setView("Reflection");
      window.scrollTo(0, 0);
    });
  }

  async function decide(id: string, status: "approved" | "dismissed") {
    if (!visible?.digest) return;
    setPending("decide");
    try {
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
    } finally {
      setPending(undefined);
    }
  }

  async function categorize(id: string, category: Category) {
    if (!visible?.digest) return;
    setPending("categorize");
    try {
      const moments = await request<DailyDigest["moments"]>(
        `/api/digests/${visible.day}/moments/${encodeURIComponent(id)}?workspace=${workspace}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ category }),
        },
      );
      setDiary(current => current?.digest && current.day === visible.day
        ? { ...current, digest: { ...current.digest, moments } }
        : current);
    } finally {
      setPending(undefined);
    }
  }

  async function removeThought(id: string) {
    setPending("delete");
    try {
      const result = await request<DiaryDay>("/api/thoughts/" + encodeURIComponent(id), { method: "DELETE" });
      removed.current.add(id);
      setPersonal(current => current?.day === result.day && current.workspaceId === result.workspaceId
        ? { ...current, thoughts: result.thoughts, digest: result.digest }
        : current);
    } finally {
      setPending(undefined);
    }
  }

  const reflectButton = (
    <button type="button" className="control primary w-full" onClick={reflect} disabled={busy}>
      {pending === "reflect" ? "Reflecting…" : demo ? "Reflect on sample day" : "Reflect on today"}
      <span aria-hidden="true">→</span>
    </button>
  );

  const refreshButton = (
    <button type="button" className="control w-full" onClick={reflect} disabled={busy}>
      {pending === "reflect" ? "Reflecting…" : "Refresh reflection"}
    </button>
  );

  const emptyDay = (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <p className="text-subtle">No thoughts yet.</p>
      <button type="button" onClick={reflect} disabled={busy}
        className="min-h-11 font-medium text-pine hover:underline">
        {pending === "reflect" ? "Reflecting…" : "Reflect on today"}
      </button>
    </div>
  );

  const workspaceSwitch = demo ? (
    <button type="button" onClick={returnToDiary} disabled={busy} aria-label="Return to my diary"
      className="min-h-11 text-sm font-semibold text-pine hover:underline">
      <span aria-hidden="true">← </span>
      <span className="sm:hidden">My diary</span>
      <span className="hidden sm:inline">Return to my diary</span>
    </button>
  ) : hasNotes || visible?.digest ? (
    <button type="button" disabled={busy} onClick={loadSample}
      className="min-h-11 text-sm font-semibold text-pine hover:underline">
      <span className="sm:hidden">Try sample</span>
      <span className="hidden sm:inline">Load Sample Messy Day</span>
    </button>
  ) : null;

  return (
    <div className="journal min-h-dvh bg-paper text-ink" data-theme={appearance.theme}
      data-motion={appearance.animate ? "on" : "off"}>
      <header className="border-b border-line/60">
        <div className="wrap flex min-h-16 flex-wrap items-center justify-between gap-2 py-2 lg:min-h-20">
          <Wordmark />
          <div className="ml-auto hidden items-center gap-4 pr-4 lg:flex">
            {demo && <span className="rounded-full bg-sage px-3 py-1 text-sm font-medium text-pine">Sample day</span>}
            {!historyOpen && workspaceSwitch}
          </div>
          {personal && !demo && (
            <button type="button" className="control" disabled={busy} aria-pressed={historyOpen}
              onClick={() => setHistoryOpen(!historyOpen)}>
              {historyOpen ? "Back to today" : "Past days"}
            </button>
          )}
          <ThemePicker appearance={appearance} />
        </div>
        {visible && !historyOpen && (
          <nav aria-label="Diary views" className="wrap flex flex-wrap items-center gap-x-3 sm:gap-x-6 lg:hidden">
            {(["Thoughts", "Reflection"] as const).map((name) => (
              <button key={name} type="button" aria-pressed={view === name} disabled={busy}
                onClick={() => setView(name)}
                className="min-h-11 flex-1 border-b-[3px] border-transparent text-[15px] font-medium text-ink aria-pressed:border-pine aria-pressed:font-bold">
                {name}
              </button>
            ))}
            {workspaceSwitch}
          </nav>
        )}
      </header>
      <main aria-busy={busy} className="pb-12">
        {historyOpen && personal ? <PastDays key={personal.workspaceId} today={personal.day} /> : <>
        {personal && !demo && <DiaryAccount workspaceId={personal.workspaceId} signedIn={!!personal.signedIn}
          reflected={!!personal.digest} busy={busy || !!draft.trim()} />}
        {visible && (
          <DayBanner day={visible.day} count={visible.thoughts.length}
            suggestions={needsRefresh ? undefined : visible.digest?.actions.length} reflecting={reflecting}
            animate={appearance.animate} theme={appearance.theme} demo={!!demo} />
        )}
        {error && (
          <div className="wrap mt-5 space-y-3">
            <p role="alert" className="notice">{error}</p>
            {!personal && (
              <button type="button" className="control" disabled={busy}
                onClick={() => void run("open", async () => setPersonal(await loadPersonalDiary()))}>Retry</button>
            )}
          </div>
        )}
        {!visible && !error && <p role="status" className="wrap mt-8 text-subtle">Opening your diary…</p>}
        {visible && (
          <div className="wrap grid items-start gap-6 pt-5 sm:pt-7 lg:grid-cols-2 lg:gap-12 lg:pt-9 [@media(max-height:600px)]:gap-y-3 [@media(max-height:600px)]:pt-3">
            <div className={reflecting ? "hidden lg:block" : ""}>
              {!demo && (
                <><Composer draft={draft} setDraft={setDraft} save={save} saving={pending === "save"} busy={busy}
                  theme={appearance.theme} animate={appearance.animate} />
                {queued.length > 0 && <section className="mt-3" aria-label="Pending thoughts">
                  <p role="status">Saved on this device</p>
                  <ul>{queued.map(note => <li className="wrap-anywhere" key={note.id}>{note.text}</li>)}</ul>
                </section>}
                {syncNotice && <p role="status">{syncNotice}</p>}</>
              )}
              {!hasNotes && !queued.length && !visible.digest && <div className="mt-2 hidden lg:block">{emptyDay}</div>}
              {hasNotes && (
                <div className={demo ? "space-y-5" : "mt-5 space-y-5"}>
                  <div className="lg:hidden">{reflectButton}</div>
                  <ThoughtFeed thoughts={visible.thoughts} title={demo ? "Sample day" : "Today’s thoughts"}
                    busy={busy} onDelete={demo ? undefined : removeThought} />
                </div>
              )}
            </div>
            <div className="contents lg:block lg:min-w-0 lg:space-y-6">
              {!demo && <MorningDashboard key={visible.workspaceId + visible.day} reflecting={reflecting} />}
              <div className={!reflecting && (hasNotes || visible.digest) ? "hidden lg:block" : ""}>
                {!hasNotes && !visible.digest ? (
                  <>
                    {reflecting && <div className="mb-5 lg:hidden">{emptyDay}</div>}
                    <SamplePreview onLoad={loadSample} busy={busy} loading={pending === "sample"} />
                  </>
                ) : visible.digest ? (
                  <div className="space-y-5">
                    {needsRefresh && (
                      <div className="space-y-2">
                        <p role="status" className="text-sm text-subtle">Refresh to include your latest thoughts.</p>
                        {refreshButton}
                      </div>
                    )}
                    <Reflection key={visible.digest.id + visible.digest.generatedAt} digest={visible.digest}
                      thoughts={visible.thoughts} busy={busy} onDecision={decide} onCategory={categorize} />
                    {!needsRefresh && refreshButton}
                  </div>
                ) : (
                  <section className="space-y-3">
                    <h3 className="heading">Ready to reflect?</h3>
                    <div className="space-y-5 rounded-2xl bg-sage p-5">
                      <p>See the good moments, what felt heavy, and up to three things to take into tomorrow.</p>
                      {reflectButton}
                    </div>
                  </section>
                )}
              </div>
            </div>
          </div>
        )}
        </>}
      </main>
    </div>
  );
}
