import { randomBytes } from "node:crypto";
import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";
import { MongoServerError } from "mongodb";
import type { NextRequest, NextResponse } from "next/server";
import { collections, type GoogleSignIn } from "./mongodb.ts";
import { issueAccountSession, readSession, tokenHash } from "./workspace.ts";

const cookieName = "mind_mirror_google_browser";
const lifetime = 10 * 60;
const secretPattern = /^[a-f0-9]{64}$/;

function browserSecret(request: NextRequest) {
  const secret = request.cookies.get(cookieName)?.value;
  return secret && secretPattern.test(secret) ? secret : null;
}

export function setGoogleBrowser(response: NextResponse, secret: string) {
  response.cookies.set(cookieName, secret, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: lifetime,
  });
}

function googleClient(request: NextRequest) {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SIGN_IN_ORIGIN } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !SIGN_IN_ORIGIN) return null;
  const redirect = new URL("/account/confirm", SIGN_IN_ORIGIN);
  if (redirect.origin !== request.nextUrl.origin) return null;
  const client = new OAuth2Client({
    clientId: GOOGLE_CLIENT_ID,
    clientSecret: GOOGLE_CLIENT_SECRET,
    redirectUri: redirect.href,
    transporterOptions: { fetchImplementation: fetch, timeout: 8000 },
  });
  return { client, audience: GOOGLE_CLIENT_ID };
}

const unavailable = { error: "Google sign-in is unavailable on this site.", status: 503 } as const;

export async function startGoogleSignIn(request: NextRequest, purpose: GoogleSignIn["purpose"], proof: unknown) {
  const google = googleClient(request);
  if (!google) return unavailable;
  const { sessions, googleSignIns } = await collections();
  let personal: string | undefined;

  if (purpose === "link") {
    const session = await readSession(request);
    if (!session || session.personal !== proof) return { error: "Reopen the diary you want to link.", status: 409 } as const;
    const owner = await sessions.findOne({ personal: session.personal });
    if (!owner || owner.googleSubject) return { error: "This diary already uses Google sign-in.", status: 409 } as const;
    personal = owner.personal;
  } else if (purpose === "migrate") {
    if (typeof proof !== "string" || !/^mm_[a-f0-9]{64}$/.test(proof)) {
      return { error: "Enter your old diary key.", status: 400 } as const;
    }
    const owner = await sessions.findOne({ accountKeyHash: tokenHash(proof), googleSubject: { $exists: false } });
    if (!owner) return { error: "The old key could not be used. If you already linked Google, choose Continue with Google.", status: 401 } as const;
    personal = owner.personal;
  }

  const browser = browserSecret(request) ?? randomBytes(32).toString("hex");
  const state = randomBytes(32).toString("hex");
  const nonce = randomBytes(32).toString("hex");
  const { codeVerifier, codeChallenge } = await google.client.generateCodeVerifierAsync();
  const url = new URL(google.client.generateAuthUrl({
    scope: ["openid", "email"], state, prompt: "select_account",
    code_challenge: codeChallenge, code_challenge_method: CodeChallengeMethod.S256,
  }));
  url.searchParams.set("nonce", nonce);
  await googleSignIns.insertOne({
    _id: tokenHash(state), browserHash: tokenHash(browser), purpose, ...(personal ? { personal } : {}),
    verifier: codeVerifier, nonce, expiresAt: new Date(Date.now() + lifetime * 1000),
  });
  return { browser, url: url.href } as const;
}

export async function finishGoogleSignIn(request: NextRequest, state: unknown, code: unknown) {
  const secret = browserSecret(request);
  const invalid = { error: "This sign-in attempt expired or was already used. Start again in the diary.", status: 400 } as const;
  if (!secret || typeof state !== "string" || !secretPattern.test(state)
    || typeof code !== "string" || !code || code.length > 2048) return invalid;
  const google = googleClient(request);
  if (!google) return unavailable;
  const { sessions, googleSignIns } = await collections();
  const intent = await googleSignIns.findOneAndDelete({
    _id: tokenHash(state), browserHash: tokenHash(secret), expiresAt: { $gt: new Date() },
  });
  if (!intent) return invalid;
  if (intent.purpose === "link" && (await readSession(request))?.personal !== intent.personal) {
    return { error: "Reopen the diary you want to link and try again.", status: 409 } as const;
  }

  let subject: string;
  try {
    const { tokens } = await google.client.getToken({ code, codeVerifier: intent.verifier });
    if (!tokens.id_token) return invalid;
    const ticket = await google.client.verifyIdToken({ idToken: tokens.id_token, audience: google.audience });
    const identity = ticket.getPayload();
    if (!identity?.sub || identity.nonce !== intent.nonce) return invalid;
    subject = identity.sub;
  } catch {
    return { error: "Google could not verify this sign-in. Start again in the diary.", status: 401 } as const;
  }

  if (intent.purpose === "signIn") {
    const owner = await sessions.findOne({ googleSubject: subject });
    if (!owner) return { error: "This Google account has no linked diary. Open your diary and choose Keep this diary across devices.", status: 404 } as const;
    return { session: await issueAccountSession(owner.personal) } as const;
  }

  if (!intent.personal) return invalid;
  try {
    const updated = await sessions.updateOne(
      { personal: intent.personal, googleSubject: { $exists: false } },
      { $set: { googleSubject: subject }, $unset: { accountKeyHash: "" } },
    );
    if (!updated.modifiedCount) return { error: "This diary already uses Google sign-in. Choose Continue with Google.", status: 409 } as const;
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      return { error: "This Google account is linked to another diary. Choose a different Google account to link this diary.", status: 409 } as const;
    }
    throw error;
  }
  return { session: await issueAccountSession(intent.personal) } as const;
}
