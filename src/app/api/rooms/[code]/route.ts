import { NextRequest, NextResponse } from "next/server";
import { getRoom, joinRoom, updateRoomAction } from "@/lib/db";

import { hasVoiceSession, roomSessionSecret, setVoiceSession } from "@/lib/voice-session";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    const room = await getRoom((await params).code);
    if (!room) {
      return NextResponse.json({ error: "Room not found" }, { status: 404 });
    }
    return NextResponse.json({ room });
  } catch (err) {
    console.error("GET /api/rooms/[code] error:", err);
    return NextResponse.json({ error: "Failed to fetch room" }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    const body = await req.json();
    const playerId = String(body.playerId ?? "").trim();
    const nickname = String(body.nickname ?? "").trim();
    const preferredSeat = typeof body.preferredSeat === "number" ? body.preferredSeat : undefined;

    if (!nickname) return NextResponse.json({ error: "Please enter your name." }, { status: 400 });
    if (!playerId || playerId.length > 64) {
      return NextResponse.json({ error: "playerId is required" }, { status: 400 });
    }

    const { code } = await params;
    if (!roomSessionSecret()) return NextResponse.json({error:"Room sessions unavailable."},{status:503});
    const existingRoom = await getRoom(code);
    if (existingRoom?.players.some((player) => player.playerId === playerId) && !hasVoiceSession(req, code, playerId)) {
      return NextResponse.json({ error: "This player is already in the room. Open the invite in a fresh tab." }, { status: 409 });
    }
    const result = await joinRoom(code, playerId, nickname, preferredSeat);
    if (!result.room) {
      return NextResponse.json({ error: result.error ?? "Unable to join room" }, { status: 400 });
    }
    const response = NextResponse.json({ room: result.room });
    setVoiceSession(req, response, result.room.code, playerId);
    return response;
  } catch (err) {
    console.error("POST /api/rooms/[code] error:", err);
    return NextResponse.json({ error: "Failed to join room" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    const body = await req.json();
    const playerId = String(body.playerId ?? "").trim();
    const action = body.action as
      | "heartbeat"
      | "toggle_ready"
      | "change_seat"
      | "start_game"
      | "return_lobby"
      | "leave";
    const seatIndex = typeof body.seatIndex === "number" ? body.seatIndex : undefined;

    if (!playerId || !["heartbeat","toggle_ready","change_seat","start_game","return_lobby","leave"].includes(action)) {
      return NextResponse.json({ error: "playerId and action are required" }, { status: 400 });
    }

    const code = (await params).code.trim().toUpperCase();
    if (!hasVoiceSession(req, code, playerId)) return NextResponse.json({error:"Room session expired. Rejoin the room."},{status:401});
    if (action !== "heartbeat") {
      const before = await getRoom(code);
      if (!before) return NextResponse.json({error:"Room not found"},{status:404});
      if (!before.players.some(p=>p.playerId===playerId)) return NextResponse.json({error:"Your membership expired. Rejoin the lobby."},{status:410});
      if ((action === "start_game" || action === "return_lobby") && before.hostPlayerId !== playerId)
        return NextResponse.json({error:"Only the host may do that."},{status:403});
    }
    const room = await updateRoomAction(code, playerId, action, seatIndex);
    if (!room) {
      return NextResponse.json({ error: "Room membership expired. Rejoin the lobby." }, { status: 410 });
    }
    if (action !== "leave" && !room.players.some(p=>p.playerId===playerId)) return NextResponse.json({error:"Your membership expired. Rejoin the lobby."},{status:410});
    if (action === "start_game" && room.status !== "playing") {
      return NextResponse.json({ error: "The host can launch once at least three players are in the room." }, { status: 409 });
    }
    return NextResponse.json({ room });
  } catch (err) {
    console.error("PATCH /api/rooms/[code] error:", err);
    return NextResponse.json({ error: "Failed to update room" }, { status: 500 });
  }
}
