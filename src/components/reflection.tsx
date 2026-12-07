"use client";

import { useState } from "react";
import { thoughtCategories, type DailyDigest, type Thought } from "../domain/models.ts";

type Decision = "approved" | "dismissed";

export function Reflection({ digest, thoughts, busy, onDecision }: {
  digest: DailyDigest;
  thoughts: Thought[];
  busy: boolean;
  onDecision: (id: string, status: Decision) => Promise<void>;
}) {
  const [failure, setFailure] = useState<{ id: string; status: Decision; message: string }>();
  const byId = new Map(thoughts.map((thought) => [thought.id, thought]));

  async function save(id: string, status: Decision) {
    setFailure(undefined);
    try {
      await onDecision(id, status);
    } catch (error) {
      setFailure({ id, status, message: error instanceof Error ? error.message : "Could not save this decision." });
    }
  }

  return (
    <section aria-labelledby="reflection-heading" className="space-y-6 border-t border-stone-300 pt-6">
      <div>
        <p className="text-sm font-medium text-stone-600">{digest.day}</p>
        <h2 id="reflection-heading" className="mt-1 text-2xl font-semibold">End-of-Day Reflection</h2>
      </div>
      {Object.keys(digest.moments).length === 0 && <p>No thoughts to reflect on for this day.</p>}
      {thoughtCategories.map((category) => {
        const moments = digest.moments[category] ?? [];
        if (moments.length === 0) return null;
        return (
          <section key={category} className="space-y-2">
            <h3 className="font-semibold">{category}</h3>
            <ul className="space-y-2">
              {moments.map((id) => (
                <li key={id} className="rounded-xl border border-stone-200 bg-white p-4 break-words [overflow-wrap:anywhere] whitespace-pre-wrap">
                  {byId.get(id)?.text ?? "Original thought unavailable."}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <section className="space-y-3">
        <h3 className="text-xl font-semibold">Tomorrow’s Top 3 Actions</h3>
        {digest.actions.length === 0 && <p>No clear next-day actions found.</p>}
        {digest.actions.slice(0, 3).map((action) => {
          const { status } = action;
          return (
            <article key={action.id} className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
              <p className="font-semibold break-words [overflow-wrap:anywhere]">{action.text}</p>
              <blockquote className="border-l-2 border-stone-300 pl-3 text-stone-600 break-words [overflow-wrap:anywhere] whitespace-pre-wrap">
                {byId.get(action.sourceThoughtId)?.text ?? "Original thought unavailable."}
              </blockquote>
              <p className="text-sm text-stone-600" aria-live="polite">Status: {status}</p>
              <div className="flex flex-wrap gap-2">
                {(["approved", "dismissed"] as const).map((choice) => (
                  <button key={choice} type="button" aria-pressed={status === choice} disabled={busy}
                    onClick={() => void save(action.id, choice)}
                    className="min-h-11 rounded-lg border border-stone-500 px-4 py-2 font-medium aria-pressed:bg-stone-900 aria-pressed:text-white">
                    {choice === "approved" ? "Approve" : "Dismiss"}
                  </button>
                ))}
              </div>
              {failure?.id === action.id && (
                <div className="space-y-2">
                  <p role="alert" className="text-red-800">{failure.message}</p>
                  <button type="button" disabled={busy} className="min-h-11 rounded-lg border px-4"
                    onClick={() => void save(action.id, failure.status)}>Retry</button>
                </div>
              )}
            </article>
          );
        })}
      </section>
    </section>
  );
}
