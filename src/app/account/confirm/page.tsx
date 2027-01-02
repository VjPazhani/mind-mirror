"use client";

import { useState } from "react";
import Link from "next/link";
import { request } from "../../../components/diary-request.ts";
import { Wordmark } from "../../../components/journal-header.tsx";
import { diaryKey, pendingNotes } from "../../../../public/offline-queue.js";

export default function ConfirmGoogleSignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setError("");
    setBusy(true);
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.has("error")) throw new Error("Google sign-in was cancelled. Return to the diary to try again.");
      const workspace = localStorage.getItem(diaryKey);
      if (workspace && pendingNotes(workspace).length) {
        throw new Error("Open your diary and let your saved thoughts sync before continuing.");
      }
      await request("/api/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation: "confirm", state: params.get("state"), code: params.get("code") }),
      });
      localStorage.removeItem(diaryKey);
      localStorage.setItem("mind-mirror:account-change", crypto.randomUUID());
      window.location.replace("/");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not open your diary.");
      setBusy(false);
    }
  }

  return <main className="journal min-h-dvh bg-paper text-ink">
    <div className="wrap space-y-5 py-8">
      <Wordmark />
      <div className="max-w-md space-y-4 rounded-2xl border border-line bg-surface p-5">
        <h2 className="heading">Confirm Google sign-in</h2>
        <p>Continue to open or link your diary.</p>
        {error && <p role="alert" className="notice">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="control primary" disabled={busy} onClick={() => void confirm()}>
            {busy ? "Opening diary…" : "Continue"}
          </button>
          <Link href="/" className="control">Back to diary</Link>
        </div>
      </div>
    </div>
  </main>;
}
