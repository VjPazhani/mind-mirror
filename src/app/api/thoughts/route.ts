import { diaryDay, nextDiaryDay } from "../../../domain/dates.ts";
import { captureThought, listDiary } from "../../../server/diary.ts";
import { diaryJson, diaryRoute } from "../../../server/diary-http.ts";
import { createSession, hasLinkedGoogle, readSession, setSessionCookie, workspaceMode } from "../../../server/workspace.ts";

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
  const signedIn = existing?.signedIn ?? false;
  const response = diaryJson({
    ...await listDiary(session[mode], day), signedIn,
    needsGoogle: signedIn && !await hasLinkedGoogle(session.personal),
  });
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
  if (body && typeof body === "object" && "id" in body) {
    if (mode !== "personal" || !("workspaceId" in body) || body.workspaceId !== session.personal) {
      return diaryJson({ error: "This thought belongs to a different diary." }, 409);
    }
    if (typeof body.id !== "string" || !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(body.id)
      || !("capturedAt" in body) || typeof body.capturedAt !== "string"
      || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(body.capturedAt)
      || !Number.isFinite(Date.parse(body.capturedAt))) {
      return diaryJson({ error: "Invalid offline capture." }, 400);
    }
    return diaryJson(await captureThought(session.personal, text, { id: body.id, capturedAt: body.capturedAt }), 201);
  }
  return diaryJson(await captureThought(session[mode], text), 201);
});
