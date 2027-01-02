import { diaryJson, diaryRoute } from "../../../server/diary-http.ts";
import { consumeEmailLink, normalizeEmail, requestEmailLink, setEmailBrowser } from "../../../server/account-email.ts";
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
    const result = await consumeEmailLink(request, body.token);
    if ("error" in result) return diaryJson({ error: result.error }, result.status);
    const response = diaryJson({ ok: true });
    setAccountCookie(response, result.session);
    return response;
  }

  const purpose = body?.operation;
  const email = normalizeEmail(body?.email);
  if (!email || (purpose !== "link" && purpose !== "signIn" && purpose !== "migrate")) {
    return diaryJson({ error: "Enter a valid email address." }, 400);
  }
  const result = await requestEmailLink(request, purpose, email, purpose === "migrate" ? body.key : body.workspaceId);
  if ("error" in result) return diaryJson({ error: result.error }, result.status);
  const response = diaryJson({ ok: true });
  setEmailBrowser(response, result.browser);
  return response;
});
