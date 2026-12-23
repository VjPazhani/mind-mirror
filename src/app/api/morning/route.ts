import { diaryDay, nextDiaryDay } from "../../../domain/dates.ts";
import { diaryJson, diaryRoute } from "../../../server/diary-http.ts";
import { morningActions, saveFollowUp } from "../../../server/morning.ts";
import { readSession, workspaceMode } from "../../../server/workspace.ts";

export const GET = diaryRoute(async (request) => {
  const session = await readSession(request);
  if (!session) return diaryJson({ error: "Open your diary first." }, 401);
  if (workspaceMode(request.nextUrl.searchParams) !== "personal") {
    return diaryJson({ error: "Open your personal diary to see today’s actions." }, 400);
  }
  const day = diaryDay(new Date().toISOString());
  return diaryJson({ day, actions: await morningActions(session.personal, day) });
});

export const PATCH = diaryRoute(async (request) => {
  const session = await readSession(request);
  if (!session) return diaryJson({ error: "Open your diary first." }, 401);
  if (workspaceMode(request.nextUrl.searchParams) !== "personal") {
    return diaryJson({ error: "Open your personal diary to update today’s actions." }, 400);
  }
  const body = await request.json().catch(() => null);
  const { day, sourceDay, id, status } = body ?? {};
  if (typeof sourceDay !== "string" || typeof id !== "string" || !id ||
      (status !== "done" && status !== "postponed")) {
    return diaryJson({ error: "Choose an action and mark it done or postpone it." }, 400);
  }
  try {
    nextDiaryDay(sourceDay);
  } catch {
    return diaryJson({ error: "Use a valid source date." }, 400);
  }
  const today = diaryDay(new Date().toISOString());
  if (day !== today) return diaryJson({ error: "A new day has started. Refresh your actions." }, 409);
  const result = await saveFollowUp(session.personal, sourceDay, id, { day: today, status });
  if (result === "missing") return diaryJson({ error: "Action unavailable in this diary." }, 404);
  if (result === "conflict") return diaryJson({ error: "This action has changed. Refresh your actions." }, 409);
  return diaryJson({ id, status });
});
