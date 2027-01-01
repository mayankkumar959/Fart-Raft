import { NextRequest, NextResponse } from "next/server";
import { pullSignals, pushSignal } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const roomCode = searchParams.get("roomCode") ?? "";
    const playerId = searchParams.get("playerId") ?? "";
    const afterId = Number(searchParams.get("afterId") ?? "0") || 0;

    if (!roomCode || !playerId) {
      return NextResponse.json({ error: "roomCode and playerId required" }, { status: 400 });
    }

    const signals = await pullSignals(roomCode, playerId, afterId);
    return NextResponse.json({ signals });
  } catch (err) {
    console.error("GET /api/signaling error:", err);
    return NextResponse.json({ error: "Failed to poll signals" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const roomCode = String(body.roomCode ?? "").trim();
    const fromPlayerId = String(body.fromPlayerId ?? "").trim();
    const toPlayerId = String(body.toPlayerId ?? "").trim();
    const signalType = body.signalType as "offer" | "answer" | "ice";
    const payload = body.payload;

    if (!roomCode || !fromPlayerId || !toPlayerId || !(signalType === "offer" || signalType === "answer" || signalType === "ice") || !payload) {
      return NextResponse.json({ error: "Missing signaling fields" }, { status: 400 });
    }

    await pushSignal(roomCode, fromPlayerId, toPlayerId, signalType, payload);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/signaling error:", err);
    return NextResponse.json({ error: "Failed to push signal" }, { status: 500 });
  }
}
