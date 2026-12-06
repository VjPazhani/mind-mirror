import { NextResponse, type NextRequest } from "next/server.js";

export function diaryJson<T>(body: T, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export function diaryRoute(handler: (request: NextRequest) => Promise<NextResponse>) {
  return async (request: NextRequest) => {
    const site = request.headers.get("sec-fetch-site");
    if (request.method === "POST" && (site === "cross-site" || site === "same-site")) {
      return diaryJson({ error: "Use the diary from its own site." }, 403);
    }

    try {
      return await handler(request);
    } catch {
      return diaryJson({ error: "The diary is temporarily unavailable. Try again." }, 503);
    }
  };
}
