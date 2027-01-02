import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

const SESSION_SECONDS = 8 * 60 * 60;
// Local memory-only development can use a process secret. Production must use
// the same configured secret on every serverless instance.
const local = globalThis as typeof globalThis & { __raftLocalSessionSecret?: string };
export function roomSessionSecret(): string | null {
  const configured = process.env.ROOM_SESSION_SECRET?.trim();
  if (configured) return configured;
  if (process.env.VERCEL || process.env.DATABASE_URL) return null;
  return local.__raftLocalSessionSecret ??= randomBytes(32).toString("hex");
}

function cookieName(code: string, playerId: string): string {
  const sessionId = createHash("sha256").update(JSON.stringify([code.toUpperCase(), playerId])).digest("hex").slice(0, 24);
  return `fart_raft_voice_${sessionId}`;
}

function signature(code: string, playerId: string, expires: number): Buffer | null {
  const secret = roomSessionSecret();
  if (!secret) return null;
  return createHmac("sha256", secret)
    .update(JSON.stringify([code.toUpperCase(), playerId, expires]))
    .digest();
}

export function hasVoiceSession(req: NextRequest, code: string, playerId: string): boolean {
  const [expiry, encoded] = req.cookies.get(cookieName(code, playerId))?.value.split(".") ?? [];
  const expires = Number(expiry);
  if (!Number.isSafeInteger(expires) || expires <= Date.now() || !encoded) return false;
  const expected = signature(code, playerId, expires);
  const supplied = Buffer.from(encoded, "base64url");
  return expected !== null && supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function setVoiceSession(req: NextRequest, res: NextResponse, code: string, playerId: string): void {
  const expires = Date.now() + SESSION_SECONDS * 1000;
  const signed = signature(code, playerId, expires);
  if (!signed) return;
  res.cookies.set(cookieName(code, playerId), `${expires}.${signed.toString("base64url")}`, {
    httpOnly: true,
    sameSite: "strict",
    secure: req.nextUrl.protocol === "https:",
    path: "/api",
    maxAge: SESSION_SECONDS
  });
}
