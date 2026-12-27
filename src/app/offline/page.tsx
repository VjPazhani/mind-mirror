"use client";

import { useEffect, useState, type FormEvent } from "react";
import { diaryKey, pendingNotes, queueNote, syncNotes } from "../../../public/offline-queue.js";
import { DayBanner, Wordmark } from "../../components/journal-header.tsx";
import { ThemePicker, useJournalTheme } from "../../components/theme-picker.tsx";
import { Composer } from "../../components/thoughts.tsx";
import { diaryDay } from "../../domain/dates.ts";

type LocalNote = { id: string; text: string };

export default function OfflineDiary() {
  const appearance = useJournalTheme();
  const [workspace, setWorkspace] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [notes, setNotes] = useState<LocalNote[]>([]);
  const [synced, setSynced] = useState<LocalNote[]>([]);
  const [day, setDay] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const workspaceId = localStorage.getItem(diaryKey);
    let active = true;
    let running = false;
    async function refresh() {
      setDay(diaryDay(new Date().toISOString()));
      setWorkspace(workspaceId);
      if (!workspaceId) {
        setError("Open your diary online once to enable offline saving.");
        return;
      }
      if (localStorage.getItem(diaryKey) !== workspaceId) {
        window.location.reload();
        return;
      }
      const pending = pendingNotes(workspaceId);
      setNotes(pending);
      if (running || !pending.length || !navigator.onLine) return;
      running = true;
      try {
        const saved: LocalNote[] = await syncNotes(workspaceId);
        if (active) {
          setSynced(current => [...current, ...saved]);
          setNotes(pendingNotes(workspaceId));
          setError("");
        }
      } catch {
        if (active) setError("Sync will retry when connected.");
      } finally {
        running = false;
      }
    }
    void refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("diary-queued", refresh);
    const timer = window.setInterval(refresh, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("diary-queued", refresh);
    };
  }, []);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      queueNote(workspace, draft);
      setDraft("");
      setError("");
      window.dispatchEvent(new Event("diary-queued"));
    } catch {
      setError("Could not save on this device. Check available storage and try again.");
    }
  }

  return <div className="journal min-h-dvh bg-paper text-ink" data-theme={appearance.theme}
    data-motion={appearance.animate ? "on" : "off"}>
    <header className="border-b border-line/60">
      <div className="wrap flex min-h-16 items-center justify-between gap-2 py-2 lg:min-h-20">
        <Wordmark /><ThemePicker appearance={appearance} />
      </div>
    </header>
    <main className="pb-12">
      {day && <DayBanner day={day} count={notes.length + synced.length} reflecting={false}
        theme={appearance.theme} animate={appearance.animate} demo={false} />}
      <div className="wrap grid items-start gap-6 pt-5 lg:grid-cols-2 lg:gap-12 lg:pt-9">
        <Composer draft={draft} setDraft={setDraft} save={save} saving={false} busy={!workspace}
          theme={appearance.theme} animate={appearance.animate} />
        <section className="min-w-0 space-y-3">
          <h3 className="heading">Your thoughts</h3>
          <div role="status" className="text-sm font-medium text-pine">
            {notes.length ? "Saved on this device" : synced.length ? "Synced" : "Offline diary"}
          </div>
          <ul className="divide-y divide-line">
            {[...synced, ...notes].map(note => <li key={note.id} className="py-2 wrap-anywhere whitespace-pre-wrap">{note.text}</li>)}
          </ul>
          {error && <p role="alert" className="notice">{error}</p>}
          <p className="text-sm text-subtle">Open the full diary online to read earlier entries and reflect.</p>
          <form action="/" method="get"><button className="control">Open full diary</button></form>
        </section>
      </div>
    </main>
  </div>;
}
