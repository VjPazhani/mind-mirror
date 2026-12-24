import { useEffect, useRef, useState } from "react";
import { nextDiaryDay } from "../domain/dates.ts";
import type { FollowUp, MorningAction } from "../domain/morning.ts";
import { request } from "./diary-request.ts";

interface Agenda {
  day: string;
  actions: MorningAction[];
}

const sourceDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function ActionRow({ action, day, disabled, onSave }: {
  action: MorningAction;
  day: string;
  disabled: boolean;
  onSave: (action: MorningAction, status: FollowUp["status"]) => void;
}) {
  const origin = nextDiaryDay(action.sourceDay) === day
    ? "From yesterday"
    : "Carried from " + sourceDate.format(new Date(action.sourceDay));
  const done = action.state === "done";
  return (
    <li className="px-3 pt-3 pb-2 sm:px-4 sm:pt-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h4 className={"font-semibold wrap-anywhere" + (done ? " text-subtle line-through" : "")}>
          {action.text}
        </h4>
        {action.state !== "open" && (
          <span className="text-sm font-semibold text-pine">{done ? "✓ Done" : "Postponed to tomorrow"}</span>
        )}
      </div>
      {action.quote ? (
        <details className="group text-sm">
          <summary className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 text-xs text-subtle">
            <span>{origin}</span>
            <span className="flex items-center gap-1 font-semibold text-pine">
              Original thought
              <svg aria-hidden="true" className="size-4 group-open:rotate-180" viewBox="0 0 16 16"
                fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 6l5 5 5-5" />
              </svg>
            </span>
          </summary>
          <blockquote className="mb-3 border-l-2 border-pine/50 pl-3 wrap-anywhere whitespace-pre-wrap text-subtle">
            “{action.quote}”
          </blockquote>
        </details>
      ) : <p className="my-2 text-xs text-subtle">{origin}</p>}
      {action.state === "open" && (
        <div role="group" aria-label={action.text} className="mb-1 grid grid-cols-2 gap-2">
          <button type="button" className="control primary" disabled={disabled} onClick={() => onSave(action, "done")}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none"
              stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="m2 8 4 4 8-8" />
            </svg>
            Done
          </button>
          <button type="button" className="control" disabled={disabled} onClick={() => onSave(action, "postponed")}>
            Postpone<span className="sr-only"> until tomorrow</span>
          </button>
        </div>
      )}
    </li>
  );
}

export function MorningDashboard({ reflecting }: { reflecting: boolean }) {
  const [agenda, setAgenda] = useState<Agenda>();
  const [collapsed, setCollapsed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const loading = useRef<AbortController | null>(null);

  useEffect(() => {
    function refresh() {
      loading.current?.abort();
      const controller = new AbortController();
      loading.current = controller;
      request<Agenda>("/api/morning", { signal: controller.signal })
        .then(result => {
          if (controller.signal.aborted) return;
          setAgenda(result);
          setError("");
        })
        .catch(() => {
          if (!controller.signal.aborted) setError("Couldn’t load today’s actions. Check your connection.");
        });
    }
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      loading.current?.abort();
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [reload]);

  async function save(action: MorningAction, status: FollowUp["status"]) {
    if (!agenda || saving) return;
    loading.current?.abort();
    setSaving(true);
    setError("");
    try {
      await request("/api/morning", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day: agenda.day, sourceDay: action.sourceDay, id: action.id, status }),
      });
      loading.current?.abort();
      setAgenda(current => current && {
        ...current,
        actions: current.actions.map(item => item.id === action.id ? { ...item, state: status } : item),
      });
    } catch (failure) {
      setError(failure instanceof TypeError ? "Couldn’t save. Reconnect and try again."
        : failure instanceof Error ? failure.message : "Couldn’t save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const actions = agenda?.actions ?? [];
  const remaining = actions.filter(action => action.state === "open").length;
  return (
    <section aria-label="Today’s actions" aria-busy={saving}
      className={reflecting ? "hidden lg:block" : actions.length ? "order-first min-w-0" : ""}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="heading">Today’s actions</h3>
        {actions.length > 0 && (
          <button type="button" aria-expanded={!collapsed} aria-controls="today-actions"
            onClick={() => setCollapsed(!collapsed)}
            className="-my-2 flex min-h-11 items-center gap-2 text-sm font-semibold text-pine">
            <span aria-live="polite">{remaining ? remaining + " open" : "All caught up"}</span>
            <svg aria-hidden="true" className={collapsed ? "" : "rotate-180"} width="16" height="16"
              viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="M3 6l5 5 5-5" />
            </svg>
          </button>
        )}
      </div>
      {error && (
        <div className="notice mb-3 flex flex-wrap items-center justify-between gap-2" role="alert">
          {error}
          <button type="button" className="control" disabled={saving} onClick={() => setReload(value => value + 1)}>Refresh</button>
        </div>
      )}
      {!actions.length && !error && (
        <p className="text-sm text-subtle">
          {agenda ? "Approve a suggestion in your reflection to see it here tomorrow." : "Checking for actions…"}
        </p>
      )}
      {agenda && actions.length > 0 && (
        <ul id="today-actions" hidden={collapsed} className="divide-y divide-line rounded-2xl border border-line bg-surface shadow-xs">
          {actions.map(action => (
            <ActionRow key={action.id} action={action} day={agenda.day} disabled={saving} onSave={save} />
          ))}
        </ul>
      )}
    </section>
  );
}
