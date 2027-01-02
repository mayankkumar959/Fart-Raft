import { NextRequest, NextResponse } from "next/server";
import { isCourseId } from "@/lib/courseIds";
import { createRoom, hasNeonDatabase } from "@/lib/db";

import { roomSessionSecret, setVoiceSession } from "@/lib/voice-session";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (process.env.VERCEL && !hasNeonDatabase()) {
    return NextResponse.json({ error: "Online rooms require a configured database." }, { status: 503 });
  }
  try {
    const body = await req.json();
    const playerId = String(body.playerId ?? "").trim();
    const nickname = String(body.nickname ?? "").trim();
    const preferredSeat = typeof body.preferredSeat === "number" ? body.preferredSeat : undefined;

    if (!nickname) return NextResponse.json({ error: "Please enter your name." }, { status: 400 });
    if (!playerId || playerId.length > 64) {
      return NextResponse.json({ error: "playerId is required" }, { status: 400 });
    }

    if (!roomSessionSecret()) return NextResponse.json({error:"Room sessions unavailable."},{status:503});
    const levelId = body.levelId ?? "original";
    if (!isCourseId(levelId)) return NextResponse.json({ error: "Unknown course." }, { status: 400 });
    const room = await createRoom(playerId, nickname, preferredSeat, levelId, body.mutators, body.cosmetics);
    const response = NextResponse.json({ room });
    setVoiceSession(req, response, room.code, playerId);
    return response;
  } catch (err) {
    console.error("POST /api/rooms error:", err);
    return NextResponse.json(
      { error: "Failed to create room" },
      { status: 500 }
    );
  }
}
