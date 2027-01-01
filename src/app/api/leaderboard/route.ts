import { NextRequest, NextResponse } from "next/server";
import { getLeaderboard, hasNeonDatabase, recordLeaderboardRun } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getLeaderboard(15);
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
    const entry = await recordLeaderboardRun({
      roomCode: body.roomCode ? String(body.roomCode) : null,
      mode: body.mode === "coop" ? "coop" : "solo",
      teamNames: Array.isArray(body.teamNames) ? body.teamNames.map(String) : ["Bear"],
      timeMs: Number(body.timeMs ?? 0),
      popsCount: Number(body.popsCount ?? 0),
      playerCount: Number(body.playerCount ?? 1)
    });
    return NextResponse.json({ entry });
  } catch (err) {
    console.error("POST /api/leaderboard error:", err);
    return NextResponse.json({ error: "Failed to record run" }, { status: 500 });
  }
}
