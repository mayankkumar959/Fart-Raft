import { NextRequest, NextResponse } from "next/server";
import { createRoom, hasNeonDatabase } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (process.env.VERCEL && !hasNeonDatabase()) {
    return NextResponse.json({ error: "Online rooms require a configured database." }, { status: 503 });
  }
  try {
    const body = await req.json();
    const playerId = String(body.playerId ?? "").trim();
    const nickname = String(body.nickname ?? "Bear").trim();
    const preferredSeat = typeof body.preferredSeat === "number" ? body.preferredSeat : undefined;

    if (!playerId) {
      return NextResponse.json({ error: "playerId is required" }, { status: 400 });
    }

    const room = await createRoom(playerId, nickname, preferredSeat);
    return NextResponse.json({ room });
  } catch (err) {
    console.error("POST /api/rooms error:", err);
    return NextResponse.json(
      { error: "Failed to create room" },
      { status: 500 }
    );
  }
}
