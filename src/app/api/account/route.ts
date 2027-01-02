import { diaryJson, diaryRoute } from "../../../server/diary-http.ts";
import { finishGoogleSignIn, setGoogleBrowser, startGoogleSignIn } from "../../../server/account-google.ts";
import { closeAccount, setAccountCookie } from "../../../server/workspace.ts";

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
  if (body?.operation === "confirm") {
    const result = await finishGoogleSignIn(request, body.state, body.code);
    if ("error" in result) return diaryJson({ error: result.error }, result.status);
    const response = diaryJson({ ok: true });
    setAccountCookie(response, result.session);
    return response;
  }

  const purpose = body?.operation;
  if (purpose !== "link" && purpose !== "signIn" && purpose !== "migrate") {
    return diaryJson({ error: "Choose a sign-in option." }, 400);
  }
  const result = await startGoogleSignIn(request, purpose, purpose === "migrate" ? body.key : body.workspaceId);
  if ("error" in result) return diaryJson({ error: result.error }, result.status);
  const response = diaryJson({ url: result.url });
  setGoogleBrowser(response, result.browser);
  return response;
});
