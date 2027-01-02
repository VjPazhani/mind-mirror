import { randomBytes } from "node:crypto";
import { MongoServerError } from "mongodb";
import type { NextRequest, NextResponse } from "next/server";
import { collections, type EmailLink } from "./mongodb.ts";
import { issueAccountSession, readSession, tokenHash } from "./workspace.ts";

const browserCookie = "mind_mirror_email_browser";
const linkLifetime = 15 * 60;
const secretPattern = /^[a-f0-9]{64}$/;

export function normalizeEmail(value: unknown) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@<>(),;:"\\]+@(?:[a-z0-9-]+\.)+[a-z0-9-]+$/.test(email) ? email : null;
}

function browserSecret(request: NextRequest) {
  const secret = request.cookies.get(browserCookie)?.value;
  return secret && secretPattern.test(secret) ? secret : null;
}

export function setEmailBrowser(response: NextResponse, secret: string) {
  response.cookies.set(browserCookie, secret, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    path: "/", maxAge: linkLifetime,
  });
}

async function takeSendSlot(key: string, limit: number) {
  const { emailLimits } = await collections();
  const windowMs = linkLifetime * 1000;
  const start = Math.floor(Date.now() / windowMs) * windowMs;
  const filter = { _id: key + ":" + start };
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(start + windowMs) } };
  try {
    const record = await emailLimits.findOneAndUpdate(filter, update, { upsert: true, returnDocument: "after" });
    return !!record && record.count <= limit;
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) return false;
    throw error;
  }
}

async function sendLink(email: string, token: string, request: NextRequest) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.SIGN_IN_FROM;
  const origin = process.env.SIGN_IN_ORIGIN;
  if (!apiKey || !from || !origin) throw new Error("Email delivery is not configured.");
  // Use a configured origin so an untrusted request host cannot choose the email destination URL.
  const link = new URL("/account/confirm", origin);
  if (link.origin !== request.nextUrl.origin) throw new Error("Email sign-in must use the configured site.");
  link.hash = token;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      from, to: [email], subject: "Your Mind Mirror sign-in link",
      text: "Open this link in the browser where you requested it, then choose Continue. The link expires in 15 minutes.\n\n"
        + link.href + "\n\nIf you did not request this link, you can ignore this email.",
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Email delivery failed.");
}

export async function requestEmailLink(request: NextRequest, purpose: EmailLink["purpose"], email: string, proof: unknown) {
  const { sessions, emailLinks } = await collections();
  const browser = browserSecret(request) ?? randomBytes(32).toString("hex");
  const browserHash = tokenHash(browser);
  let owner;

  if (purpose === "link") {
    const session = await readSession(request);
    if (!session || session.personal !== proof) return { error: "Reopen the diary you want to link.", status: 409 } as const;
    owner = await sessions.findOne({ personal: session.personal });
    if (!owner || owner.email) return { error: "This diary already uses email sign-in.", status: 409 } as const;
  } else if (purpose === "migrate") {
    if (typeof proof !== "string" || !/^mm_[a-f0-9]{64}$/.test(proof)) {
      return { error: "Enter your old diary key.", status: 400 } as const;
    }
    owner = await sessions.findOne({ accountKeyHash: tokenHash(proof), email: { $exists: false } });
    if (!owner) return { error: "The old key could not be used. If you already moved to email, choose Sign in.", status: 401 } as const;
  } else {
    owner = await sessions.findOne({ email });
    if (!owner) return { browser } as const;
  }

  if (!await takeSendSlot("email:" + tokenHash(email), 4)
      || !await takeSendSlot("diary:" + owner.personal, 6)
      || !await takeSendSlot("all", 20)) {
    return { error: "Too many links requested. Try again in a few minutes.", status: 429 } as const;
  }

  const token = randomBytes(32).toString("hex");
  const id = tokenHash(token);
  await emailLinks.insertOne({
    _id: id, browserHash, email, personal: owner.personal, purpose, expiresAt: new Date(Date.now() + linkLifetime * 1000),
  });
  try {
    await sendLink(email, token, request);
  } catch {
    await emailLinks.deleteOne({ _id: id });
    return { error: "Couldn’t send the email. Try again shortly.", status: 503 } as const;
  }
  return { browser } as const;
}

export async function consumeEmailLink(request: NextRequest, token: unknown) {
  const secret = browserSecret(request);
  const invalid = { error: "This link is unavailable. Request a new link and open it in the same browser.", status: 400 } as const;
  if (!secret || typeof token !== "string" || !secretPattern.test(token)) return invalid;
  const { sessions, emailLinks } = await collections();
  const filter = { _id: tokenHash(token), browserHash: tokenHash(secret), expiresAt: { $gt: new Date() } };
  const pending = await emailLinks.findOne(filter);
  if (!pending) return invalid;
  if (pending.purpose === "link" && (await readSession(request))?.personal !== pending.personal) {
    return { error: "Reopen the diary you want to link and request a new email.", status: 409 } as const;
  }
  const link = await emailLinks.findOneAndDelete(filter);
  if (!link) return invalid;

  if (link.purpose === "signIn") {
    if (!await sessions.findOne({ personal: link.personal, email: link.email })) return invalid;
  } else {
    try {
      const updated = await sessions.updateOne(
        { personal: link.personal, email: { $exists: false } },
        { $set: { email: link.email }, $unset: { accountKeyHash: "" } },
      );
      if (!updated.modifiedCount) {
        return { error: "This diary already uses email sign-in. Request a sign-in link.", status: 409 } as const;
      }
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000) {
        return { error: "This email is already linked to another diary. Sign in to that diary or use a different email here.", status: 409 } as const;
      }
      throw error;
    }
  }
  return { session: await issueAccountSession(link.personal) } as const;
}
