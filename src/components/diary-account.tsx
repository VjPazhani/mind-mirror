"use client";

import { useState, type FormEvent } from "react";
import { request } from "./diary-request.ts";
import { diaryKey, pendingNotes } from "../../public/offline-queue.js";

export function DiaryAccount({ workspaceId, signedIn, reflected, busy }: {
  workspaceId: string; signedIn: boolean; reflected: boolean; busy: boolean;
}) {
  const [mode, setMode] = useState<"signIn" | "create" | null>(null);
  const [key, setKey] = useState("");
  const [saved, setSaved] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  function open(next: typeof mode) {
    setMode(next);
    setError("");
    setSaved(false);
    setKey(next === "create" ? "mm_" + Array.from(crypto.getRandomValues(new Uint8Array(32)),
      byte => byte.toString(16).padStart(2, "0")).join("") : "");
  }

  async function submit(operation: "signIn" | "signOut" | "create") {
    setSending(true);
    setError("");
    try {
      if (pendingNotes(workspaceId).length) throw new Error("Let your saved thoughts sync before changing accounts.");
      await request("/api/account", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation, key: key.trim(), workspaceId }) });
      localStorage.removeItem(diaryKey);
      localStorage.setItem("mind-mirror:account-change", crypto.randomUUID());
      window.location.reload();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not change accounts.");
      setSending(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (mode) void submit(mode);
  }

  return <section aria-label="Diary account" className="wrap my-3 space-y-2 text-sm">
    {signedIn ? <button className="control" disabled={busy || sending} onClick={() => void submit("signOut")}>Sign out</button>
      : mode ? <form onSubmit={onSubmit} className="max-w-lg space-y-3 rounded-xl border border-line bg-surface p-4">
        <label className="block">{mode === "create" ? "Save your private sign-in key" : "Private sign-in key"}
          <input className="mt-1 block w-full rounded border border-line bg-paper p-2" required
            type={mode === "create" ? "text" : "password"} autoComplete={mode === "create" ? "off" : "current-password"}
            value={key} readOnly={mode === "create"} onChange={e => setKey(e.target.value)} />
        </label>
        {mode === "create" ? <>
          <p>Keep this key in your password manager. Anyone with it can open your diary. There is no email reset.</p>
          <label className="block"><input type="checkbox" checked={saved} onChange={e => setSaved(e.target.checked)} /> I saved my key</label>
        </> : <p>Your guest diary on this device will be available again when you sign out.</p>}
        <button className="control primary" disabled={busy || sending || (mode === "create" && !saved)}>
          {mode === "create" ? "Connect this diary" : "Open account diary"}
        </button>{" "}
        <button type="button" className="control" disabled={sending} onClick={() => open(null)}>Cancel</button>
      </form> : <>
        {reflected && <button className="control" disabled={busy} onClick={() => open("create")}>Keep this diary across devices</button>}{" "}
        <button className="control" disabled={busy} onClick={() => open("signIn")}>Sign in</button>
      </>}
    {error && <p role="alert" className="notice">{error}</p>}
  </section>;
}
