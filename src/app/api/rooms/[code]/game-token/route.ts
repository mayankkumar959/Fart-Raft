import { NextRequest, NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { getRoom } from "@/lib/db";
import { hasVoiceSession } from "@/lib/voice-session";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const url = process.env.LIVEKIT_URL?.trim().replace(/^http/, "ws");
  const key = process.env.LIVEKIT_API_KEY?.trim();
  const secret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!url || !/^wss?:\/\//.test(url) || !key || !secret || !process.env.ROOM_SESSION_SECRET?.trim()) {
    return NextResponse.json({ error: "Game relay unavailable" }, { status: 503 });
  }
  try {
    const { code } = await params;
    const { playerId } = await req.json();
    if (typeof playerId !== "string" || !hasVoiceSession(req, code, playerId)) {
      return NextResponse.json({ error: "Join the room first." }, { status: 401 });
    }
    const room = await getRoom(code);
    if (!room?.players.some(p => p.playerId === playerId)) {
      return NextResponse.json({ error: "Room membership expired." }, { status: 403 });
    }
    // Separate game room: media publishing denied; client never subscribes to tracks.
    const token = new AccessToken(key, secret, { identity: playerId, ttl: "2h" });
    token.addGrant({ roomJoin: true, room: `fart-raft-game-${room.code}`, canPublishData: true, canPublish: false, canSubscribe: true });
    return NextResponse.json({ url, token: await token.toJwt() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not connect game relay." }, { status: 500 });
  }
}
