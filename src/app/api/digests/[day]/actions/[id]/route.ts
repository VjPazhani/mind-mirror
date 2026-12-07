import { nextDiaryDay } from "../../../../../../domain/dates.ts";
import { diaryJson, diaryRoute } from "../../../../../../server/diary-http.ts";
import { saveDecision } from "../../../../../../server/digests.ts";
import { readSession, workspaceMode } from "../../../../../../server/workspace.ts";

export const PATCH = diaryRoute(async (request, { params }: { params: Promise<{ day: string; id: string }> }) => {
  const mode = workspaceMode(request.nextUrl.searchParams);
  if (!mode) return diaryJson({ error: "Choose the personal or demo diary." }, 400);
  const { day, id } = await params;
  try {
    nextDiaryDay(day);
  } catch {
    return diaryJson({ error: "Use a valid diary date in YYYY-MM-DD format." }, 400);
  }
  const body = await request.json().catch(() => null);
  const status = body?.status;
  if (status !== "approved" && status !== "dismissed") {
    return diaryJson({ error: "Choose Approve or Dismiss." }, 400);
  }
  const session = await readSession(request);
  if (!session) return diaryJson({ error: "Open your diary before saving a decision." }, 401);

  const action = await saveDecision(session[mode], day, id, status);
  return action ? diaryJson(action) : diaryJson({ error: "Action not found in this diary." }, 404);
});
