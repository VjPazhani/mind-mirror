import { useEffect, useRef, useState } from "react";
import { resolveTheme, themeChoice, themes, type ThemeChoice } from "./themes.ts";

const preferenceKey = "mind-mirror.theme";
const motionKey = "mind-mirror.pause-motion";

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The selected appearance still works when storage is unavailable.
  }
}

export function useJournalTheme() {
  const [choice, setChoice] = useState<ThemeChoice>("automatic");
  const [hour, setHour] = useState(8);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(true);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      setHour(new Date().getHours());
      setReduced(preference.matches);
    };
    const restore = () => {
      try {
        setChoice(themeChoice(localStorage.getItem(preferenceKey)));
        setPaused(localStorage.getItem(motionKey) === "true");
      } catch {
        // Keep the automatic default in storage-restricted browsers.
      }
    };
    restore();
    sync();
    const timer = window.setInterval(sync, 30_000);
    preference.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("storage", restore);
    return () => {
      window.clearInterval(timer);
      preference.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("storage", restore);
    };
  }, []);

  return {
    theme: resolveTheme(choice, hour),
    choice,
    reduced,
    animate: !reduced && !paused,
    choose(value: ThemeChoice) {
      setChoice(value);
      remember(preferenceKey, value);
    },
    toggleMotion() {
      setPaused(!paused);
      remember(motionKey, String(!paused));
    },
  };
}

function ThemeIcon({ name }: { name: ThemeChoice }) {
  const paths = {
    automatic: "M12 6v6l4 2 M12 2a10 10 0 1 0 .01 0",
    morning: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M12 7a5 5 0 1 0 .01 0",
    evening: "M2 17h20M5 20h14M5 14a7 7 0 0 1 14 0M12 2v2M3 6l1.5 1.5M21 6l-1.5 1.5",
    night: "M20.8 14.5A9.3 9.3 0 0 1 9.5 3.2 9.4 9.4 0 1 0 20.8 14.5Z",
    winter: "M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M3.6 10.6l4-1.1-1-4M17.4 18.5l-1-4 4-1.1M3.6 13.4l4 1.1-1 4M17.4 5.5l-1 4 4 1.1",
  };
  return (
    <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none">
      <path d={paths[name]} />
    </svg>
  );
}

export function ThemePicker({ appearance }: { appearance: ReturnType<typeof useJournalTheme> }) {
  const { theme, choice, choose, animate, toggleMotion, reduced } = appearance;
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!picker.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div ref={picker} className="relative z-10 ml-auto lg:ml-0"
      onBlur={(event) => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={(event) => { if (event.key === "Escape" && open) close(); }}>
      <button type="button" ref={trigger} aria-expanded={open} aria-controls="theme-picker"
        onClick={() => setOpen(!open)}
        className="flex min-h-11 items-center gap-1.5 rounded-xl bg-sage px-3 text-sm font-semibold text-ink capitalize sm:text-base">
        <ThemeIcon name={theme} />
        <span className="sr-only">Theme: {choice === "automatic" && "automatic, "}</span>{theme}
        <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 6l5 5 5-5" />
        </svg>
      </button>
      <div hidden={!open} id="theme-picker" role="group" aria-label="Appearance"
        className="absolute top-full right-0 mt-2 max-h-[calc(100dvh-5rem)] w-56 max-w-[90vw] overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-xl">
        {(["automatic", ...themes] as const).map((name) => (
          <button key={name} type="button" aria-pressed={choice === name}
            className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium capitalize hover:bg-sage aria-pressed:bg-sage"
            onClick={() => { choose(name); close(); }}>
            <ThemeIcon name={name} />{name}
            {choice === name && <span aria-hidden="true" className="ml-auto">✓</span>}
          </button>
        ))}
        <label className="mt-1 flex min-h-11 items-center justify-between gap-2 border-t border-line px-3 text-sm">
          {reduced ? "Reduced motion on" : "Animations"}
          <input type="checkbox" checked={animate} disabled={reduced} onChange={toggleMotion}
            className="size-4 accent-pine" />
        </label>
      </div>
    </div>
  );
}
