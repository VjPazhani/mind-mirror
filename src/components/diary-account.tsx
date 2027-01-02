"use client";

import { useState, type FormEvent } from "react";
import { request } from "./diary-request.ts";
import { diaryKey, pendingNotes } from "../../public/offline-queue.js";

type Operation = "signIn" | "link" | "migrate" | "signOut";

export function DiaryAccount({ workspaceId, signedIn, needsGoogle, reflected, busy }: {
  workspaceId: string;
  signedIn: boolean;
  needsGoogle: boolean;
  reflected: boolean;
  busy: boolean;
}) {
  const [migrating, setMigrating] = useState(false);
  const [key, setKey] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  async function submit(operation: Operation) {
    setSending(true);
    setError("");
    try {
      if (pendingNotes(workspaceId).length) throw new Error("Let your saved thoughts sync before changing accounts.");
      const result = await request<{ url?: string }>("/api/account", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation, workspaceId, ...(operation === "migrate" ? { key: key.trim() } : {}) }),
      });
      if (operation === "signOut") {
        localStorage.removeItem(diaryKey);
        localStorage.setItem("mind-mirror:account-change", crypto.randomUUID());
        window.location.reload();
        return;
      }
      if (!result.url) throw new Error("Could not start Google sign-in.");
      window.location.assign(result.url);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not change accounts.");
      setSending(false);
    }
  }

  function migrate(event: FormEvent) {
    event.preventDefault();
    void submit("migrate");
  }

  return <section aria-label="Diary account" className="space-y-2 text-sm">
    {migrating ? (
      <form onSubmit={migrate} className="space-y-3 rounded-xl border border-line bg-surface p-3">
        <p>Use your old key once to link this diary to Google.</p>
        <label className="block">
          Old diary key
          <input className="mt-1 block w-full rounded border border-line bg-paper p-2" required
            type="password" autoComplete="current-password" maxLength={67}
            value={key} onChange={event => setKey(event.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button className="control primary" disabled={busy || sending}>Link diary with Google</button>
          <button type="button" className="control" disabled={sending} onClick={() => {
            setMigrating(false);
            setKey("");
            setError("");
          }}>Cancel</button>
        </div>
      </form>
    ) : signedIn ? (
      <div className="flex flex-wrap gap-2">
        {needsGoogle && <button type="button" className="control" disabled={busy || sending} onClick={() => void submit("link")}>Link this diary to Google</button>}
        <button type="button" className="control" disabled={busy || sending} onClick={() => void submit("signOut")}>Sign out</button>
      </div>
    ) : (
      <div className="flex flex-wrap gap-2">
        <button type="button" className="control primary" disabled={busy || sending} onClick={() => void submit("signIn")}>Continue with Google</button>
        {reflected && <button type="button" className="control" disabled={busy || sending} onClick={() => void submit("link")}>Keep this diary across devices</button>}
        <button type="button" className="min-h-11 font-medium text-pine hover:underline" disabled={sending}
          onClick={() => { setError(""); setMigrating(true); }}>I have an old diary key</button>
      </div>
    )}
    {error && <p role="alert" className="notice">{error}</p>}
  </section>;
}
