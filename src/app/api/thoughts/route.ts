import { diaryDay, nextDiaryDay } from "../../../domain/dates.ts";
import { captureThought, listDiary } from "../../../server/diary.ts";
import { diaryJson, diaryRoute } from "../../../server/diary-http.ts";
import { createSession, readSession, setSessionCookie } from "../../../server/workspace.ts";

function workspaceMode(params: URLSearchParams) {
  const mode = params.get("workspace") ?? "personal";
  return mode === "personal" || mode === "demo" ? mode : null;
}

export const GET = diaryRoute(async (request) => {
  const params = request.nextUrl.searchParams;
  const mode = workspaceMode(params);
  const day = params.get("day") ?? diaryDay(new Date().toISOString());
  try {
    nextDiaryDay(day);
  } catch {
    return diaryJson({ error: "Use a valid diary date in YYYY-MM-DD format." }, 400);
  }
  if (!mode) return diaryJson({ error: "Choose the personal or demo diary." }, 400);

  const existing = await readSession(request);
  const { session, token } = existing ? { session: existing, token: null } : await createSession();
  const response = diaryJson(await listDiary(session[mode], day));
  if (token) setSessionCookie(response, token);
  return response;
});

export const POST = diaryRoute(async (request) => {
  const mode = workspaceMode(request.nextUrl.searchParams);
  if (!mode) return diaryJson({ error: "Choose the personal or demo diary." }, 400);

  const body: unknown = await request.json().catch(() => null);
  const text = body && typeof body === "object" && "text" in body && typeof body.text === "string"
    ? body.text.trim()
    : "";
  if (!text || text.length > 5000) {
    return diaryJson({ error: "Enter a thought between 1 and 5000 characters." }, 400);
  }

  const session = await readSession(request);
  if (!session) return diaryJson({ error: "Open your diary before saving." }, 401);
  return diaryJson(await captureThought(session[mode], text), 201);
});
