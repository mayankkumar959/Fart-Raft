import { CLASSIC_MUTATORS, rulesKey, fixedCoopRulesKey, validRulesKey } from "@/game/features/catalog";
import { getRoom } from "@/lib/db";
import { MIN_COOP_PLAYERS } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";
import { courseIdForRoom, isCourseId, leaderboardScope } from "@/lib/courseIds";
import { getLeaderboard, hasNeonDatabase, recordLeaderboardRun } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const level = req.nextUrl.searchParams.get("level") ?? "original";
    if (!isCourseId(level)) return NextResponse.json({ error: "Unknown course." }, { status: 400 });
    const rule = req.nextUrl.searchParams.get("rules") ?? "classic";
    if (!validRulesKey(rule)) return NextResponse.json({ error: "Invalid rules." }, { status: 400 });
    const data = await getLeaderboard(15, level, req.nextUrl.searchParams.get("sort") === "pops" ? "pops" : "time", rule, req.nextUrl.searchParams.get("includeGhost") === "1");
    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/leaderboard error:", err);
    return NextResponse.json({ error: "Failed to load leaderboard" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (process.env.VERCEL && !hasNeonDatabase()) {
    return NextResponse.json({ error: "The online leaderboard requires a configured database." }, { status: 503 });
  }
  try {
    const body = await req.json();
    const mode = body.mode === "coop" ? "coop" : "solo";
    const roomCode = body.roomCode ? String(body.roomCode).trim().toUpperCase() : null;
    const level = body.levelId ?? (mode === "coop" ? courseIdForRoom(roomCode) : "original");
    if (!isCourseId(level) || (mode === "coop" && (!roomCode || !/^(?:[A-Z2-9]{6}|0[1-8][A-Z2-9]{4})$/.test(roomCode) || courseIdForRoom(roomCode) !== level))) {
      return NextResponse.json({ error: "Invalid course or room." }, { status: 400 });
    }
    if (![body.timeMs, body.popsCount ?? 0, body.playerCount ?? 1].every(value => Number.isFinite(Number(value)))) {
      return NextResponse.json({ error: "Invalid run statistics." }, { status: 400 });
    }
    const room = mode === "coop" && roomCode ? await getRoom(roomCode) : null;
    if(mode==="coop"&&body.fixedCrew===true&&(!room||room.status!=="playing"||room.players.length<MIN_COOP_PLAYERS))return NextResponse.json({error:"Fixed crew is no longer racing."},{status:409});
    const rule = mode==="coop"&&body.fixedCrew===true ? fixedCoopRulesKey(room?.mutators??body.mutators??CLASSIC_MUTATORS,room?.players.length??Number(body.playerCount)) : rulesKey(room?.mutators ?? body.mutators ?? CLASSIC_MUTATORS);
    const entry = await recordLeaderboardRun({
      roomCode: leaderboardScope(level, roomCode, mode),
      mode,
      teamNames: Array.isArray(body.teamNames) ? body.teamNames.map(String) : ["Bear"],
      timeMs: Number(body.timeMs ?? 0),
      popsCount: Number(body.popsCount ?? 0),
      playerCount: Number(body.playerCount ?? 1), rulesKey: rule, ghostPath: body.ghostPath
    });
    return NextResponse.json({ entry });
  } catch (err) {
    console.error("POST /api/leaderboard error:", err);
    return NextResponse.json({ error: "Failed to record run" }, { status: 500 });
  }
}
