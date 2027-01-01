import { NextResponse } from "next/server";
import { ensureSchema, hasNeonDatabase } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const configured = hasNeonDatabase();
    if (process.env.VERCEL && !configured) {
      return NextResponse.json({ ok: false, database: "unconfigured" }, { status: 503 });
    }
    const connected = configured ? await ensureSchema() : false;
    return NextResponse.json({
      ok: true,
      database: connected ? "neon-postgres" : "memory-fallback",
      timestamp: new Date().toISOString()
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Database error" },
      { status: 500 }
    );
  }
}
