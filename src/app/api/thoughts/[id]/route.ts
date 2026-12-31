import { deleteThought } from "../../../../server/diary.ts";
import { diaryJson, diaryRoute } from "../../../../server/diary-http.ts";
import { readSession } from "../../../../server/workspace.ts";

export const DELETE = diaryRoute(async (request, { params }: { params: Promise<{ id: string }> }) => {
  const session = await readSession(request);
  if (!session) return diaryJson({ error: "Open your diary before deleting a thought." }, 401);
  const { id } = await params;
  const diary = await deleteThought(session.personal, id);
  return diary ? diaryJson(diary) : diaryJson({ error: "Thought not found in your diary." }, 404);
});
