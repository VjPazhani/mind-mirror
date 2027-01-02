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
  needsGoogle?: boolean;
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
  const menu = useRef<HTMLDetailsElement>(null);
  const personalId = personal?.workspaceId;
  const personalDay = personal?.day;
  const busy = !!pending || (!personal && !error);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || !menu.current?.open) return;
      menu.current.open = false;
      menu.current.querySelector("summary")?.focus();
    }
    function closeOnOutsideClick(event: PointerEvent) {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) {
        menu.current.open = false;
      }
    }
    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("pointerdown", closeOnOutsideClick);
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("pointerdown", closeOnOutsideClick);
    };
  }, []);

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
      if (menu.current) menu.current.open = false;
      setHistoryOpen(false);
      setView("Thoughts");
      window.scrollTo(0, 0);
    });
  }

  function returnToDiary() {
    void run("return", async () => {
      setPersonal(await loadPersonalDiary());
      setDemo(undefined);
      if (menu.current) menu.current.open = false;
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

  function navigate(next: typeof view | "Past days") {
    if (menu.current) menu.current.open = false;
    setHistoryOpen(next === "Past days");
    if (next !== "Past days") setView(next);
    window.scrollTo(0, 0);
  }

  return (
    <div className="journal min-h-dvh bg-paper text-ink" data-theme={appearance.theme}
      data-motion={appearance.animate ? "on" : "off"}>
      <header className="border-b border-line/60">
        <div className="wrap flex min-h-15 items-center gap-2 py-2 lg:min-h-18">
          <Wordmark />
          {personal && !demo && (
            <button type="button" className="control ml-auto hidden lg:inline-flex" disabled={busy}
              aria-pressed={historyOpen} onClick={() => navigate(historyOpen ? "Thoughts" : "Past days")}>
              {historyOpen ? "Back to today" : "Past days"}
            </button>
          )}
          <ThemePicker appearance={appearance} />
          {visible && <details ref={menu} className="relative z-20 lg:ml-2">
            <summary aria-label="Diary menu" className="control px-3"><span aria-hidden="true">⋯</span></summary>
            <div className="absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-2rem)] space-y-2 rounded-2xl border border-line bg-surface p-3 shadow-xl">
              {demo ? (
                <button type="button" className="control w-full" disabled={busy} onClick={returnToDiary}>Return to my diary</button>
              ) : personal && <>
                <DiaryAccount workspaceId={personal.workspaceId} signedIn={!!personal.signedIn} needsGoogle={!!personal.needsGoogle}
                  reflected={!!personal.digest} busy={busy || !!draft.trim()} />
                <button type="button" className="control w-full" disabled={busy} onClick={loadSample}>Try an example</button>
              </>}
            </div>
          </details>}
        </div>
      </header>
      <main aria-busy={busy} className="pb-24 lg:pb-12">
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
        {historyOpen && personal ? <PastDays key={personal.workspaceId} today={personal.day} /> : visible && (
          <div className="wrap space-y-4 pt-4 lg:space-y-6 lg:pt-6">
            <DayBanner day={visible.day} count={visible.thoughts.length} reflecting={reflecting}
              animate={appearance.animate} theme={appearance.theme} demo={!!demo} compact />
            <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-12">
              <div className={reflecting ? "hidden lg:block" : ""}>
                {!demo && (
                  <>
                    <Composer draft={draft} setDraft={setDraft} save={save} saving={pending === "save"} busy={busy}
                      theme={appearance.theme} animate={appearance.animate} />
                    {queued.length > 0 && <section className="mt-3" aria-label="Pending thoughts">
                      <p role="status">Saved on this device</p>
                      <ul>{queued.map(note => <li className="wrap-anywhere" key={note.id}>{note.text}</li>)}</ul>
                    </section>}
                    {syncNotice && <p role="status">{syncNotice}</p>}
                  </>
                )}
                <div className="mt-5 space-y-3">
                  <ThoughtFeed thoughts={visible.thoughts} title={demo ? "Sample thoughts" : "Today’s thoughts"}
                    busy={busy} onDelete={demo ? undefined : removeThought} />
                  {!hasNotes && <p className="text-sm text-subtle">No thoughts yet.</p>}
                  {(hasNotes || visible.digest) && (
                    <div className="lg:hidden">{visible.digest && !needsRefresh ? (
                      <button type="button" className="control primary w-full" onClick={() => navigate("Reflection")}>
                        View today’s reflection <span aria-hidden="true">→</span>
                      </button>
                    ) : reflectButton}</div>
                  )}
                  {demo && <button type="button" className="control" disabled={busy} onClick={returnToDiary}>Return to my diary</button>}
                  {!demo && !hasNotes && !visible.digest && (
                    <button type="button" className="control lg:hidden" disabled={busy} onClick={loadSample}>
                      Try an example
                    </button>
                  )}
                </div>
                {!demo && <MorningDashboard key={visible.workspaceId + visible.day} />}
              </div>
              <div className={reflecting ? "min-w-0" : "hidden lg:block lg:min-w-0"}>
                {visible.digest ? (
                  <div className="space-y-4">
                    {needsRefresh && <p role="status" className="text-sm text-subtle">Refresh to include your latest thoughts.</p>}
                    <Reflection key={visible.digest.id + visible.digest.generatedAt} digest={visible.digest}
                      thoughts={visible.thoughts} busy={busy} onDecision={decide} onCategory={categorize} />
                    {refreshButton}
                  </div>
                ) : (
                  <div className="space-y-5">
                    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
                      <h3 className="heading">Ready to reflect?</h3>
                      <p className="text-sm text-subtle">See what mattered today and what to carry into tomorrow.</p>
                      {reflectButton}
                    </section>
                    {!demo && !hasNotes && <SamplePreview onLoad={loadSample} busy={busy} loading={pending === "sample"} />}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
      {visible && (
        <nav aria-label="Diary views" className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] lg:hidden">
          <div className="wrap grid grid-cols-3">
            {(["Thoughts", "Reflection", "Past days"] as const).map(name => (
              <button key={name} type="button" disabled={busy || (name === "Past days" && !!demo)}
                aria-current={(historyOpen ? name === "Past days" : view === name) ? "page" : undefined}
                className="min-h-12 border-t-2 border-transparent text-sm font-medium text-subtle aria-[current=page]:border-pine aria-[current=page]:font-bold aria-[current=page]:text-pine disabled:opacity-60"
                onClick={() => navigate(name)}>
                {name === "Thoughts" ? demo ? "Sample day" : "Today" : name}
              </button>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
