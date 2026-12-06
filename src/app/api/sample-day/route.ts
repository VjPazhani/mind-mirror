import { loadSampleDay } from "../../../server/diary.ts";
import { diaryJson, diaryRoute } from "../../../server/diary-http.ts";
import { readSession } from "../../../server/workspace.ts";

export const POST = diaryRoute(async (request) => {
  const session = await readSession(request);
  if (!session) return diaryJson({ error: "Open your diary before loading the sample." }, 401);
  return diaryJson(await loadSampleDay(session.demo));
});
