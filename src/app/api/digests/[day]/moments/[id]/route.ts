import { nextDiaryDay } from "../../../../../../domain/dates.ts";
import { thoughtCategories } from "../../../../../../domain/models.ts";
import { diaryJson, diaryRoute } from "../../../../../../server/diary-http.ts";
import { correctMoment } from "../../../../../../server/digests.ts";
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
  const category = thoughtCategories.find(entry => entry === body?.category);
  if (!category) return diaryJson({ error: "Choose a reflection category." }, 400);
  const session = await readSession(request);
  if (!session) return diaryJson({ error: "Open your diary before changing a category." }, 401);
  const moments = await correctMoment(session[mode], day, id, category);
  return moments ? diaryJson(moments) : diaryJson({ error: "Thought not found in this reflection." }, 404);
});
