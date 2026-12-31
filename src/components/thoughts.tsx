import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Thought } from "../domain/models.ts";
import { scenes, themes, type Theme } from "./themes.ts";

const captureTime = new Intl.DateTimeFormat("en-US", {
  hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
});

function WritingExample({ theme, animate }: { theme: Theme; animate: boolean }) {
  const hint = useRef<HTMLSpanElement>(null);
  const [text, setText] = useState(scenes[theme].example);
  useEffect(() => {
    if (!animate || !hint.current) return;
    const examples = [
      scenes[theme].example,
      ...themes.filter((name) => theme !== name).map((name) => scenes[name].example),
      "That article about indexes finally clicked…",
    ];
    let next = 1;
    let length = 0;
    let timer: number;
    let visible = false;
    function type() {
      const example = examples[next];
      setText(example.slice(0, ++length));
      if (length === example.length) {
        next = (next + 1) % examples.length;
        length = 0;
      }
      timer = window.setTimeout(type, length ? 65 : 4200);
    }
    function sync() {
      window.clearTimeout(timer);
      if (visible && !document.hidden) timer = window.setTimeout(type, length ? 65 : 4200);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(hint.current);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [theme, animate]);

  return (
    <span ref={hint} aria-hidden="true"
      className="pointer-events-none absolute inset-0 p-1 font-display text-[clamp(1rem,4.8vw,1.3rem)] leading-snug italic">
      {animate ? text : scenes[theme].example}
      {animate && <span className="ml-1 border-l border-current motion-safe:animate-pulse" />}
    </span>
  );
}

export function Composer({ draft, setDraft, save, saving, busy, theme, animate }: {
  draft: string;
  setDraft: (value: string) => void;
  save: (event: FormEvent<HTMLFormElement>) => void;
  saving: boolean;
  busy: boolean;
  theme: Theme;
  animate: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <form onSubmit={save}>
      <label htmlFor="thought" className="heading mb-3 block">What’s on your mind?</label>
      <p id="diary-privacy" className="mb-3 text-sm text-subtle">Anyone using this browser profile can open the current diary. Sign out of your account on shared devices.</p>
      <div className="rounded-2xl border border-line bg-surface p-3 shadow-xs focus-within:border-pine sm:p-4">
        <div className="relative">
          <textarea id="thought" aria-describedby="diary-privacy" value={draft} onChange={(event) => setDraft(event.target.value)}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            disabled={busy} maxLength={5000} rows={2}
            className="writing-area block w-full resize-y p-1 text-base leading-6 focus-visible:outline-none" />
          {!draft && !focused && <WritingExample key={animate ? theme : "paused"} theme={theme} animate={animate} />}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-line/60 pt-2">
          <span className="text-xs text-subtle tabular-nums">{draft.length} / 5000</span>
          <button disabled={busy || !draft.trim()} className="control primary">
            {saving ? "Saving…" : "Save thought"}
            <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none"
              stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M10 3v14M3 10h14" />
            </svg>
          </button>
        </div>
      </div>
    </form>
  );
}

export function ThoughtFeed({ thoughts, title, busy, onDelete }: {
  thoughts: Thought[];
  title: string;
  busy?: boolean;
  onDelete?: (id: string) => Promise<void>;
}) {
  const [confirm, setConfirm] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);

  async function remove(id: string) {
    if (!onDelete) return;
    setDeleting(true);
    setFeedback("");
    try {
      await onDelete(id);
      setConfirm(undefined);
      heading.current?.focus();
    } catch {
      setFeedback("Couldn’t finish deleting. Check your connection and try again.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section aria-labelledby="diary-heading">
      <h3 ref={heading} tabIndex={-1} id="diary-heading" className="heading">{title}</h3>
      <ol className="mt-2 divide-y divide-line">
        {thoughts.map(({ id, text, capturedAt }) => (
          <li key={id} className="py-3 sm:grid sm:grid-cols-[5rem_1fr] sm:gap-2 sm:py-4">
            <time dateTime={capturedAt} className="mb-1 block text-xs font-medium text-subtle tabular-nums sm:pt-1">
              {captureTime.format(new Date(capturedAt))}
            </time>
            <div className="min-w-0">
              <p className="leading-6 wrap-anywhere whitespace-pre-wrap">{text}</p>
              {onDelete && (confirm === id ? (
                <div className="mt-2 space-y-2">
                  <p className="text-sm text-subtle">Remove this thought from your diary, reflection and actions?</p>
                  {feedback && <p role="alert" className="notice">{feedback}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="control" disabled={busy || deleting} onClick={() => void remove(id)}>
                      {deleting ? "Deleting…" : "Confirm delete"}
                    </button>
                    <button type="button" className="control" disabled={deleting} onClick={() => setConfirm(undefined)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <button type="button" className="min-h-11 text-sm font-semibold text-pine hover:underline"
                  disabled={busy || deleting} onClick={() => { setFeedback(""); setConfirm(id); }}>Delete thought</button>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function SamplePreview({ onLoad, loading, busy }: {
  onLoad: () => void; loading: boolean; busy: boolean;
}) {
  return (
    <section aria-labelledby="sample-heading">
      <h3 id="sample-heading" className="heading mb-3">From thought to action</h3>
      <div className="flex flex-col gap-3 rounded-2xl bg-sage p-3 sm:gap-4 sm:p-5">
        <button type="button" className="control primary w-full text-base" disabled={busy} onClick={onLoad}>
          {loading ? "Loading sample…" : "Load Sample Messy Day"} <span aria-hidden="true">→</span>
        </button>
        <blockquote className="px-1 font-display text-[clamp(1rem,4.4vw,1.25rem)] leading-snug italic">
          I’ll send Mo the numbers tomorrow.
        </blockquote>
        <p className="flex items-center gap-2 px-2 font-semibold sm:text-lg">
          <svg aria-hidden="true" className="size-5 shrink-0 text-pine" viewBox="0 0 20 20"
            stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 2v5q0 6 6 6h10m-5-5 5 5-5 5" />
          </svg>
          Send Mo the numbers.
        </p>
      </div>
    </section>
  );
}
