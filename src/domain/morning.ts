import type { ImplicitAction } from "./models.ts";

export type FollowUp = NonNullable<ImplicitAction["followUp"]>;
export type MorningAction = {
  id: string;
  sourceDay: string;
  text: string;
  quote?: string;
  state: "open" | FollowUp["status"];
};

// Older digests kept only id and status when an action dropped out of the top three.
export type SavedDecision = Pick<ImplicitAction, "id" | "status" | "followUp"> &
  Partial<Pick<ImplicitAction, "text" | "targetDay" | "sourceThoughtId">>;

export function morningState(action: SavedDecision, today: string): MorningAction["state"] | undefined {
  if (action.status !== "approved" || (action.targetDay && action.targetDay > today)) return;
  const last = action.followUp;
  if (!last) return "open";
  if (last.day === today) return last.status;
  // A postponement lasts for the rest of the day it was made, even on overdue items.
  if (last.status === "postponed" && last.day < today) return "open";
}
