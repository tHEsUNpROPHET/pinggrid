import { NextResponse } from "next/server";
import { ensureSchema, getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const started = performance.now();
  try {
    await ensureSchema();
    const sql = getDb();
    await sql`SELECT 1 AS ok`;
    const dbLatencyMs = Math.max(1, Math.round(performance.now() - started));

    return NextResponse.json({
      status: "ok",
      service: "pinggrid",
      database: "connected",
      dbLatencyMs,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return NextResponse.json(
      {
        status: "error",
        service: "pinggrid",
        database: "disconnected",
        error: error instanceof Error ? error.message : "Database error",
      },
      { status: 500 }
    );
  }
}
