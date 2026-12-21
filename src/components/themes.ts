export const themes = ["morning", "evening", "night", "winter"] as const;
export type Theme = (typeof themes)[number];
export type ThemeChoice = "automatic" | Theme;

export function themeChoice(value: string | null): ThemeChoice {
  return themes.find((theme) => theme === value) ?? "automatic";
}

// The scenery follows the reader's clock. Diary dates still come from the server.
export function resolveTheme(choice: ThemeChoice, localHour: number): Theme {
  if (choice !== "automatic") return choice;
  if (localHour >= 5 && localHour < 16) return "morning";
  if (localHour >= 16 && localHour < 19) return "evening";
  return "night";
}

export const scenes = {
  morning: { greeting: "Good morning", message: "A fresh start.", example: "I need to follow up with Priya…" },
  evening: { greeting: "Good evening", message: "How was your day?", example: "Finally hit a perfect straight drive…" },
  night: { greeting: "Good night", message: "Take a moment to unwind.", example: "I feel like I’m falling behind…" },
  winter: { greeting: "A quiet moment", message: "Settle in and write.", example: "Mum called. That made me smile…" },
};
