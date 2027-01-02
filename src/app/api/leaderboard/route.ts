import { CLASSIC_MUTATORS, rulesKey, fixedCoopRulesKey, validRulesKey } from "@/game/features/catalog";
import { getRoom } from "@/lib/db";
import { hasVoiceSession } from "@/lib/voice-session";
import { issueRaceTicket, readRaceTicket, verifyRaceResult } from "@/lib/race-ticket";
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
    if (body.action === "start") {
      const mode = body.mode === "coop" ? "coop" : "solo";
      const roomCode = typeof body.roomCode === "string" ? body.roomCode.trim().toUpperCase() : null;
      const playerId = typeof body.playerId === "string" ? body.playerId.trim() : "";
      const level = body.levelId;
      if (!playerId || playerId.length>64 || !isCourseId(level)) return NextResponse.json({error:"Invalid race."},{status:400});
      if (mode==="coop") {
        if (!roomCode || courseIdForRoom(roomCode)!==level || !hasVoiceSession(req,roomCode,playerId))
          return NextResponse.json({error:"Join the room as host first."},{status:401});
        const room=await getRoom(roomCode);
        if (!room || room.status!=="playing" || room.hostPlayerId!==playerId || room.players.length<MIN_COOP_PLAYERS || room.matchEpoch!==body.matchEpoch)
          return NextResponse.json({error:"Crew is not racing in this match."},{status:409});
        const ticket=issueRaceTicket({mode,level,roomCode,matchEpoch:room.matchEpoch,playerId,rule:fixedCoopRulesKey(room.mutators,room.players.length),teamNames:room.players.map(p=>p.nickname.trim().slice(0,20)||"Bear")});
        return ticket?NextResponse.json({ticket}):NextResponse.json({error:"Race sessions unavailable."},{status:503});
      }
      const name=typeof body.nickname==="string"?body.nickname.trim().slice(0,20):"";
      if(!name)return NextResponse.json({error:"Name required."},{status:400});
      const ticket=issueRaceTicket({mode,level,roomCode:null,matchEpoch:0,playerId,rule:rulesKey(body.mutators??CLASSIC_MUTATORS),teamNames:[name]});
      return ticket?NextResponse.json({ticket}):NextResponse.json({error:"Race sessions unavailable."},{status:503});
    }
    // Every score must reference a server-issued race. No arbitrary public
    // statistics or legacy unsigned submissions. Roster and rules are signed
    // once at start, so a guest leaving just after victory doesn't erase a run.
    const claims=readRaceTicket(body.ticket);
    if (!claims) return NextResponse.json({error:"Missing or expired race ticket."},{status:401});
    if (claims.mode==="coop" && (!claims.roomCode || !hasVoiceSession(req,claims.roomCode,claims.playerId)))
      return NextResponse.json({error:"Only the original host may save this race."},{status:403});
    const verified=verifyRaceResult(claims,body.timeMs,body.popsCount,body.ghostPath);
    if(!verified)return NextResponse.json({error:"Race timing or course trace could not be verified."},{status:422});
    const entry=await recordLeaderboardRun({
      roomCode:leaderboardScope(claims.level,claims.roomCode,claims.mode),
      mode:claims.mode,teamNames:claims.teamNames,playerCount:claims.teamNames.length,
      rulesKey:claims.rule,attemptId:claims.id,...verified
    });
    return NextResponse.json({entry});
  } catch (err) {
    console.error("POST /api/leaderboard error:",err);
    return NextResponse.json({error:"Failed to record run"},{status:500});
  }
}
