import { NextResponse, type NextRequest } from "next/server.js";

export function diaryJson<T>(body: T, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export function diaryRoute<Context extends [] | [unknown]>(
  handler: (request: NextRequest, ...context: Context) => Promise<NextResponse>,
) {
  return async (request: NextRequest, ...context: Context) => {
    const site = request.headers.get("sec-fetch-site");
    if (request.method !== "GET" && (site === "cross-site" || site === "same-site")) {
      return diaryJson({ error: "Use the diary from its own site." }, 403);
    }

    try {
      return await handler(request, ...context);
    } catch {
      return diaryJson({ error: "The diary is temporarily unavailable. Try again." }, 503);
    }
  };
}
