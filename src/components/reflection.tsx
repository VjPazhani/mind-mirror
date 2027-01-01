"use client";

import { useRef, useState } from "react";
import { thoughtCategories, type Category, type DailyDigest, type Thought } from "../domain/models.ts";

type Decision = "approved" | "dismissed";

const groups: { title: string; categories: Category[]; color: string }[] = [
  { title: "Good moments", categories: ["Wholesome Moment"], color: "bg-sage" },
  { title: "What felt heavy", categories: ["Vent/Negative Thought"], color: "bg-peach" },
  {
    title: "Other thoughts",
    categories: thoughtCategories.filter((c) => c !== "Wholesome Moment" && c !== "Vent/Negative Thought"),
    color: "border border-line bg-surface",
  },
];

function Chevron() {
  return (
    <svg aria-hidden="true" className="size-4 shrink-0 text-subtle group-aria-expanded:rotate-180 group-open:rotate-180"
      viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M3 6l5 5 5-5" />
    </svg>
  );
}

export function Reflection({ digest, thoughts, busy = false, onDecision, onCategory }: {
  digest: DailyDigest;
  thoughts: Thought[];
  busy?: boolean;
  onDecision?: (id: string, status: Decision) => Promise<void>;
  onCategory?: (id: string, category: Category) => Promise<void>;
}) {
  const [failure, setFailure] = useState<{ id: string; status: Decision; message: string }>();
  const [expanded, setExpanded] = useState<string | null>();
  const headings = useRef(new Map<string, HTMLButtonElement>());
  const momentsHeading = useRef<HTMLHeadingElement>(null);
  const [categoryFeedback, setCategoryFeedback] = useState<{ message: string; error: boolean }>();
  const byId = new Map(thoughts.map((thought) => [thought.id, thought]));
  const actions = digest.actions.slice(0, 3);
  const pending = actions.filter((action) => action.status === "pending");
  const openId = expanded === undefined ? pending[0]?.id : expanded;

  async function save(id: string, status: Decision) {
    if (!onDecision) return;
    setFailure(undefined);
    try {
      await onDecision(id, status);
      const next = pending.find((action) => action.id !== id);
      setExpanded(next?.id ?? null);
      headings.current.get(next?.id ?? id)?.focus({ preventScroll: true });
    } catch (error) {
      setFailure({ id, status, message: error instanceof Error ? error.message : "Could not save this decision." });
    }
  }

  function renderGroups(featured: boolean) {
    return <div className="space-y-2">
        {groups.filter(group => (group.title !== "Other thoughts") === featured).map(({ title, categories, color }) => {
          const present = categories.filter((category) => digest.moments[category]?.length);
          if (!present.length) return null;
          const count = present.reduce((sum, category) => sum + (digest.moments[category]?.length ?? 0), 0);
          return (
            <details key={title} open={featured || undefined} className={"group rounded-xl " + color}>
              <summary className="flex min-h-12 items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold sm:text-base">
                {title}
                <span className="ml-auto text-sm font-normal text-subtle">{count}</span>
                <Chevron />
              </summary>
              <div className="space-y-4 px-4 pb-4">
                {present.map((category) => (
                  <section key={category}>
                    <h4 className="mb-1.5 text-xs font-semibold text-pine">{category}</h4>
                    <ul className="space-y-2 text-[15px]">
                      {digest.moments[category]?.map((id) => (
                        <li key={id} className="relative min-w-0">
                          <p className={onCategory ? "min-h-11 pr-12 wrap-anywhere whitespace-pre-wrap" : "wrap-anywhere whitespace-pre-wrap"}>{byId.get(id)?.text ?? "Original thought unavailable."}</p>
                          {onCategory && <details className="mt-1">
                            <summary aria-label="Change category" className="absolute right-0 top-0 flex size-11 items-center justify-center rounded-lg text-lg text-pine hover:bg-paper"><span aria-hidden="true">⋯</span></summary>
                            <form className="flex flex-wrap items-end gap-2 pb-2" onSubmit={async event => {
                              event.preventDefault();
                              const value = new FormData(event.currentTarget).get("category");
                              const selected = thoughtCategories.find(entry => entry === value);
                              if (!selected || selected === category || busy) return;
                              setCategoryFeedback(undefined);
                              try {
                                await onCategory(id, selected);
                                setCategoryFeedback({ message: `Moved to ${selected}.`, error: false });
                                momentsHeading.current?.focus();
                              } catch {
                                setCategoryFeedback({ message: "Couldn’t save the category. Try again.", error: true });
                              }
                            }}>
                              <label className="block text-sm">
                                Category
                                <select name="category" className="control block max-w-full bg-surface"
                                  defaultValue={category} disabled={busy}>
                                  {thoughtCategories.map(entry => <option key={entry}>{entry}</option>)}
                                </select>
                              </label>
                              <button type="submit" className="control" disabled={busy}>Save category</button>
                            </form>
                          </details>}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </details>
          );
        })}
    </div>;
  }

  return (
    <section aria-label="End-of-Day Reflection" className="space-y-4">
      <h3 ref={momentsHeading} tabIndex={-1} className="sr-only">Moments from your day</h3>
      {categoryFeedback && <p className="notice mb-3"
        role={categoryFeedback.error ? "alert" : "status"}>{categoryFeedback.message}</p>}
      {Object.keys(digest.moments).length === 0 && <p>No thoughts to reflect on for this day.</p>}
      {renderGroups(true)}
      <section aria-label="Suggested actions">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
          <h3 className="heading">For tomorrow</h3>
          {actions.length > 0 && (
            <p className="text-xs text-subtle tabular-nums sm:text-sm" role="status">
              {actions.length - pending.length} of {actions.length} reviewed
            </p>
          )}
        </div>
        <div className="divide-y divide-line rounded-2xl border border-line bg-surface shadow-xs">
          {!actions.length && <p className="p-4 text-subtle">No clear next-day actions found.</p>}
          {actions.map((action, index) => {
            const open = action.id === openId;
            const panelId = "action-panel-" + index;
            return (
              <article key={action.id}>
                <h4>
                  <button type="button" aria-expanded={open} aria-controls={panelId} aria-disabled={busy}
                    ref={(button) => {
                      if (button) headings.current.set(action.id, button);
                      else headings.current.delete(action.id);
                    }}
                    onClick={() => { if (!busy) setExpanded(open ? null : action.id); }}
                    className="group flex min-h-13 w-full items-center gap-2.5 rounded-xl p-3 text-left text-[15px] leading-snug font-semibold hover:bg-sage/40 sm:p-4 sm:text-base">
                    <span className="flex-1 wrap-anywhere">
                      {action.text}
                      {(!onDecision || action.status !== "pending") && (
                        <span className="mt-1 block text-xs font-medium text-pine capitalize">{action.status}</span>
                      )}
                    </span>
                    <Chevron />
                  </button>
                </h4>
                <div hidden={!open} id={panelId} className="space-y-3 px-3 pb-3 sm:px-4 sm:pb-4">
                  <blockquote className="ml-2 border-l-2 border-pine/50 pl-3 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap text-subtle">
                    “{byId.get(action.sourceThoughtId)?.text ?? "Original thought unavailable."}”
                  </blockquote>
                  {onDecision && <div className="grid grid-cols-2 gap-2">
                    {(["approved", "dismissed"] as const).map((choice) => (
                      <button key={choice} type="button" aria-pressed={action.status === choice}
                        disabled={busy || action.status === choice}
                        onClick={() => void save(action.id, choice)}
                        className={choice === "approved" ? "control primary" : "control"}>
                        {choice === "approved" ? "Approve" : "Dismiss"}
                      </button>
                    ))}
                  </div>}
                  {failure?.id === action.id && (
                    <div className="space-y-2">
                      <p role="alert" className="notice">{failure.message}</p>
                      <button type="button" disabled={busy} className="control"
                        onClick={() => void save(action.id, failure.status)}>Retry</button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
      {renderGroups(false)}
    </section>
  );
}
