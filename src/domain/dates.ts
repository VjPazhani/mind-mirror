const diaryDate = new Intl.DateTimeFormat("en", {
  timeZone: "Asia/Kolkata",
  calendar: "iso8601",
  numberingSystem: "latn",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Convert an ISO capture timestamp to the diary's local calendar date. */
export function diaryDay(capturedAt: string): string {
  const parts = Object.fromEntries(
    diaryDate.formatToParts(new Date(capturedAt)).map(({ type, value }) => [type, value]),
  );
  return parts.year.padStart(4, "0") + "-" + parts.month + "-" + parts.day;
}

export function nextDiaryDay(day: string): string {
  // Advance the calendar date in UTC to avoid depending on the host time zone.
  const date = new Date(day + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) {
    throw new RangeError("Expected a valid diary date in YYYY-MM-DD format");
  }
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
