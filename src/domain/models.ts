export const thoughtCategories = [
  "Action/Task",
  "Work",
  "Health",
  "Knowledge",
  "Vent/Negative Thought",
  "Wholesome Moment",
] as const;

export type Category = (typeof thoughtCategories)[number];

export interface Thought {
  id: string;
  workspaceId: string;
  text: string;
  capturedAt: string;
  day: string;
  category: Category;
}

export interface ImplicitAction {
  id: string;
  sourceThoughtId: string;
  text: string;
  category: Category;
  targetDay: string;
  /** Rule score from 0 to 1. */
  confidence: number;
  status: "pending" | "approved" | "dismissed";
  /** Diary day when the user tapped Done or Postpone, separate from approval. */
  followUp?: { day: string; status: "done" | "postponed" };
}

export interface DailyDigest {
  id: string;
  workspaceId: string;
  day: string;
  generatedAt: string;
  /** Source thought IDs grouped by category. */
  moments: Partial<Record<Category, string[]>>;
  actions: ImplicitAction[];
}
