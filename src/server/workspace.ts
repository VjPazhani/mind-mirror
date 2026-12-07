import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { collections } from "./mongodb.ts";

const cookieName = "mind_mirror_workspace";
const tokenPattern = /^[a-f0-9]{64}$/;

export function workspaceMode(params: URLSearchParams) {
  const mode = params.get("workspace") ?? "personal";
  return mode === "personal" || mode === "demo" ? mode : null;
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function readSession(request: NextRequest) {
  const token = request.cookies.get(cookieName)?.value;
  if (!token || !tokenPattern.test(token)) return null;
  const { sessions } = await collections();
  return sessions.findOne({ _id: tokenHash(token) });
}

export async function createSession() {
  const token = randomBytes(32).toString("hex");
  const session = { _id: tokenHash(token), personal: randomUUID(), demo: randomUUID() };
  const { sessions } = await collections();
  await sessions.insertOne(session);
  return { session, token };
}

export function setSessionCookie(response: NextResponse, token: string) {
  response.cookies.set(cookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}
