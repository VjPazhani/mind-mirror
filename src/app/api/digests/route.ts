import { nextDiaryDay } from "../../../domain/dates.ts";
import { diaryJson, diaryRoute } from "../../../server/diary-http.ts";
import { regenerateDigest } from "../../../server/digests.ts";
import { readSession, workspaceMode } from "../../../server/workspace.ts";

export const POST = diaryRoute(async (request) => {
  const mode = workspaceMode(request.nextUrl.searchParams);
  if (!mode) return diaryJson({ error: "Choose the personal or demo diary." }, 400);

  const body = await request.json().catch(() => null);
  const day = body?.day;
  try {
    if (typeof day !== "string") throw new Error();
    nextDiaryDay(day);
  } catch {
    return diaryJson({ error: "Use a valid diary date in YYYY-MM-DD format." }, 400);
  }
  const session = await readSession(request);
  if (!session) return diaryJson({ error: "Open your diary before reflecting." }, 401);
  return diaryJson(await regenerateDigest(session[mode], day));
});
