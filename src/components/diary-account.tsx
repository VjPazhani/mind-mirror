"use client";

import { useState, type FormEvent } from "react";
import { request } from "./diary-request.ts";
import { diaryKey, pendingNotes } from "../../public/offline-queue.js";

type Mode = "signIn" | "link" | "migrate";

export function DiaryAccount({ workspaceId, signedIn, needsEmail, reflected, busy }: {
  workspaceId: string;
  signedIn: boolean;
  needsEmail: boolean;
  reflected: boolean;
  busy: boolean;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [email, setEmail] = useState("");
  const [key, setKey] = useState("");
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  function open(next: Mode | null) {
    setMode(next);
    setError("");
    setSent(false);
    setKey("");
    if (!next) setEmail("");
  }

  async function submit(operation: Mode | "signOut") {
    setSending(true);
    setError("");
    try {
      if (pendingNotes(workspaceId).length) throw new Error("Let your saved thoughts sync before changing accounts.");
      await request("/api/account", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation, email, workspaceId, ...(operation === "migrate" ? { key: key.trim() } : {}) }),
      });
      if (operation === "signOut") {
        localStorage.removeItem(diaryKey);
        localStorage.setItem("mind-mirror:account-change", crypto.randomUUID());
        window.location.reload();
        return;
      }
      setKey("");
      setSent(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not change accounts.");
    } finally {
      setSending(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (mode) void submit(mode);
  }

  return <section aria-label="Diary account" className="space-y-2 text-sm">
    {sent ? <div className="space-y-2">
      <p role="status">Check your inbox. If a link was sent, open it in this browser within 15 minutes.</p>
      <button type="button" className="control" onClick={() => open(mode)}>Back</button>
    </div> : mode ? (
      <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-line bg-surface p-3">
        {mode === "link" && <p>Link this diary to your email so you can open it on another device.</p>}
        {mode === "migrate" && (
          <label className="block">
            Old diary key
            <input className="mt-1 block w-full rounded border border-line bg-paper p-2" required
              type="password" autoComplete="current-password" maxLength={67}
              value={key} onChange={event => setKey(event.target.value)} />
          </label>
        )}
        <label className="block">
          Email address
          <input className="mt-1 block w-full rounded border border-line bg-paper p-2" required
            type="email" autoComplete="email" maxLength={254}
            value={email} onChange={event => setEmail(event.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button className="control primary" disabled={busy || sending}>{sending ? "Sending…" : "Send sign-in link"}</button>
          <button type="button" className="control" disabled={sending} onClick={() => open(null)}>Cancel</button>
        </div>
        {mode === "signIn" && (
          <button type="button" className="min-h-11 font-medium text-pine hover:underline" disabled={sending}
            onClick={() => open("migrate")}>I have an old diary key</button>
        )}
      </form>
    ) : signedIn ? (
      <div className="flex flex-wrap gap-2">
        {needsEmail && <button type="button" className="control" disabled={busy || sending} onClick={() => open("link")}>Add email sign-in</button>}
        <button type="button" className="control" disabled={busy || sending} onClick={() => void submit("signOut")}>Sign out</button>
      </div>
    ) : (
      <div className="flex flex-wrap gap-2">
        {reflected && <button type="button" className="control" disabled={busy} onClick={() => open("link")}>Keep this diary across devices</button>}
        <button type="button" className="control" disabled={busy} onClick={() => open("signIn")}>Sign in</button>
      </div>
    )}
    {error && <p role="alert" className="notice">{error}</p>}
  </section>;
}
