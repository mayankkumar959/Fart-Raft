import { NextRequest, NextResponse } from "next/server";
import { AccessToken, TrackSource } from "livekit-server-sdk";
import { getRoom } from "@/lib/db";
import { hasVoiceSession } from "@/lib/voice-session";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const url = process.env.LIVEKIT_URL?.trim().replace(/^http/, "ws");
  const key = process.env.LIVEKIT_API_KEY?.trim();
  const secret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!url || !/^wss?:\/\//.test(url) || !key || !secret || !process.env.ROOM_SESSION_SECRET?.trim()) {
    return NextResponse.json({ error: "LiveKit voice is not configured on this server." }, { status: 503 });
  }

  try {
    const { code } = await params;
    const { playerId } = await req.json();
    if (typeof playerId !== "string" || !hasVoiceSession(req, code, playerId)) {
      return NextResponse.json({ error: "Rejoin the room to start voice chat." }, { status: 401 });
    }
    const room = await getRoom(code);
    const player = room?.players.find((item) => item.playerId === playerId);
    if (!room || !player) {
      return NextResponse.json({ error: "Your room membership expired. Rejoin to start voice chat." }, { status: 403 });
    }

    const token = new AccessToken(key, secret, { identity: playerId, name: player.nickname, ttl: "2h" });
    token.addGrant({
      roomJoin: true,
      room: `fart-raft-${room.code}`,
      canPublish: true,
      canPublishSources: [TrackSource.MICROPHONE],
      canSubscribe: true,
      canPublishData: false
    });
    return NextResponse.json({ url, token: await token.toJwt() }, {
      headers: { "Cache-Control": "no-store" }
    });
  } catch {
    return NextResponse.json({ error: "Could not start voice chat. Try again." }, { status: 500 });
  }
}
