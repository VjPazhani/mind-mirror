import { diaryJson, diaryRoute } from "../../../server/diary-http.ts";
import { closeAccount, openAccount, setAccountCookie } from "../../../server/workspace.ts";

export const POST = diaryRoute(async request => {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return diaryJson({ error: "Use the sign-in form." }, 415);
  }
  const body = await request.json().catch(() => null);
  if (body?.operation === "signOut") {
    await closeAccount(request);
    const response = diaryJson({ ok: true });
    setAccountCookie(response, null);
    return response;
  }
  const claim = body?.operation === "create";
  if ((!claim && body?.operation !== "signIn") || typeof body.key !== "string" ||
      !/^mm_[a-f0-9]{64}$/.test(body.key) || (claim && typeof body.workspaceId !== "string")) {
    return diaryJson({ error: "Enter a valid diary sign-in key." }, 400);
  }
  const token = await openAccount(request, body.key, claim ? body.workspaceId : undefined);
  if (!token) return diaryJson({ error: claim ? "Reload your diary and try again." : "The sign-in key was not recognized." }, claim ? 409 : 401);
  const response = diaryJson({ ok: true });
  setAccountCookie(response, token);
  return response;
});
