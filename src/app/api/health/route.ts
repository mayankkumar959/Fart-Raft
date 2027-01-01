import { NextResponse } from "next/server";
import { ensureSchema, hasNeonDatabase, getSql } from "@/lib/db";

export const dynamic = "force-dynamic";
function databaseRegion():string|null {
  try {
    // Return ONLY the cloud region token, never host/account/connection credentials.
    const hostname=new URL(process.env.DATABASE_URL??"").hostname;
    return hostname.match(/(?:^|\.)([a-z]{2}-(?:east|west|north|south|central|southeast|northeast|southwest|northwest)-[0-9])(?:\.|$)/)?.[1]??null;
  }catch{return null;}
}

export async function GET() {
  try {
    const configured = hasNeonDatabase();
    if (process.env.VERCEL && !configured) {
      return NextResponse.json({ ok: false, database: "unconfigured" }, { status: 503 });
    }
    const connected = configured ? await ensureSchema() : false;
    const sql=getSql();let databaseRoundTripMs:number|null=null;
    if(sql){const start=performance.now();await sql`SELECT 1 AS alive`;databaseRoundTripMs=Math.round(performance.now()-start);}
    return NextResponse.json({
      ok: true,
      database: connected ? "neon-postgres" : "memory-fallback",
      databaseRegion:configured?databaseRegion():null,
      functionRegion:process.env.VERCEL_REGION??null,
      databaseRoundTripMs,
      timestamp: new Date().toISOString()
    },{headers:{"Cache-Control":"no-store"}});
  } catch {
    return NextResponse.json(
      { ok: false, error: "Database error" }, { status: 500 }
    );
  }
}
