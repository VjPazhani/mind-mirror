import Image from "next/image";
import { LandscapeMotion } from "./landscape-motion.tsx";
import { scenes, type Theme } from "./themes.ts";

const dateLabel = new Intl.DateTimeFormat("en-GB", {
  weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata",
});

export function Wordmark() {
  return (
    <h1 className="flex items-center gap-2 text-[clamp(1.08rem,5.5vw,1.55rem)] font-bold tracking-tight">
      <svg aria-hidden="true" className="size-8 shrink-0 text-pine sm:size-10" viewBox="0 0 32 32"
        fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
        <path d="M6 17a10 10 0 0 1 20 0M16 1v3M5 6l2 2m20-2-2 2M2 13l2 .5m26-.5-2 .5M2 19h28M5 23h22M9 27h14" />
      </svg>
      Mind Mirror
    </h1>
  );
}

export function DayBanner({ day, count, suggestions, reflecting, theme, animate, demo, compact = false }: {
  day: string;
  count: number;
  suggestions?: number;
  reflecting: boolean;
  theme: Theme;
  animate: boolean;
  demo: boolean;
  compact?: boolean;
}) {
  const { greeting, message } = scenes[theme];
  return (
    <div className={compact ? "day-banner compact-banner" : "day-banner"}>
      <div aria-hidden="true" className="scenery" key={theme}>
        <Image src={`/themes/${theme}.webp`} alt="" width={1774} height={887}
          loading="eager" fetchPriority="high" unoptimized className="size-full" />
        <LandscapeMotion theme={theme} animate={animate} />
      </div>
      <div className="wrap relative">
        <time dateTime={day} className="block text-[clamp(.67rem,3vw,.875rem)] font-bold tracking-[.13em] uppercase">
          {demo && !compact && <span className="lg:hidden">Sample day · </span>}
          {dateLabel.format(new Date(day)).replace(" ", ", ")}
        </time>
        <h2 className="mt-1 font-display text-[clamp(1.65rem,8.7vw,3.35rem)] leading-[1.15] font-bold tracking-tight sm:text-[clamp(2rem,5vw,3.35rem)]">
          {compact ? (reflecting ? "Your reflection" : demo ? "Sample day" : "Today") : <>
            <span className="lg:hidden">{reflecting ? "Your reflection" : greeting}</span>
            <span className="hidden lg:inline">{greeting}</span>
          </>}
        </h2>
        {!compact && <p className="mt-1 text-[clamp(.9rem,4.2vw,1.2rem)] font-medium">
          {count === 0 ? message : count + (count === 1 ? " thought" : " thoughts")}
          {suggestions !== undefined && count > 0 && (
            <> · {suggestions} {suggestions === 1 ? "suggestion" : "suggestions"}</>
          )}
        </p>}
      </div>
    </div>
  );
}
