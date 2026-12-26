import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { collections } from "./mongodb.ts";

const cookieName = "mind_mirror_workspace";
const accountCookie = "mind_mirror_account";
const accountLifetime = 30 * 24 * 60 * 60;
const tokenPattern = /^[a-f0-9]{64}$/;

export function workspaceMode(params: URLSearchParams) {
  const mode = params.get("workspace") ?? "personal";
  return mode === "personal" || mode === "demo" ? mode : null;
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function readSession(request: NextRequest) {
  const accountToken = request.cookies.get(accountCookie)?.value;
  if (accountToken && tokenPattern.test(accountToken)) {
    const { accountSessions } = await collections();
    const active = await accountSessions.findOne({ _id: tokenHash(accountToken), expiresAt: { $gt: new Date() } });
    if (active) return { ...active, signedIn: true };
  }
  const token = request.cookies.get(cookieName)?.value;
  if (!token || !tokenPattern.test(token)) return null;
  const { sessions } = await collections();
  const guest = await sessions.findOne({ _id: tokenHash(token) });
  // Claiming the diary revokes the original guest cookie as an access credential.
  return guest && !guest.accountKeyHash ? { ...guest, signedIn: false } : null;
}

export async function openAccount(request: NextRequest, key: string, claim: string | undefined) {
  const { sessions, accountSessions } = await collections();
  const accountKeyHash = tokenHash(key);
  if (claim !== undefined) {
    const guest = await readSession(request);
    if (!guest || guest.signedIn || guest.personal !== claim) return null;
    const updated = await sessions.updateOne({ _id: guest._id, accountKeyHash: { $exists: false } }, { $set: { accountKeyHash } });
    if (!updated.modifiedCount) return null;
  }
  const owner = await sessions.findOne({ accountKeyHash });
  if (!owner) return null;
  const token = randomBytes(32).toString("hex");
  await accountSessions.insertOne({ _id: tokenHash(token), personal: owner.personal, demo: randomUUID(),
    expiresAt: new Date(Date.now() + accountLifetime * 1000) });
  return token;
}

export async function closeAccount(request: NextRequest) {
  const token = request.cookies.get(accountCookie)?.value;
  if (token && tokenPattern.test(token)) {
    const { accountSessions } = await collections();
    await accountSessions.deleteOne({ _id: tokenHash(token) });
  }
}

export function setAccountCookie(response: NextResponse, token: string | null) {
  response.cookies.set(accountCookie, token ?? "", { httpOnly: true, sameSite: "lax",
    secure: process.env.NODE_ENV === "production", path: "/", maxAge: token ? accountLifetime : 0 });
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
