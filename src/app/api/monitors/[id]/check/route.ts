import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getDb } from "@/lib/db";
import { recordProbeResult, runMonitorProbe } from "@/lib/probe-engine";
import { checkRateLimit } from "@/lib/rate-limit";
import { toIsoString, toNullableIsoString } from "@/lib/utils";
import type { MonitorMethod, MonitorRecord, MonitorStatus } from "@/lib/types";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = checkRateLimit(`probe:${session.userId}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Rate limit reached. Try again in ${rl.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const { id } = await context.params;
    await ensureSchema();
    const sql = getDb();

    const rows = (await sql`
      SELECT * FROM pg_monitors WHERE id = ${id} AND user_id = ${session.userId} LIMIT 1
    `) as Record<string, unknown>[];

    if (rows.length === 0) {
      return NextResponse.json({ error: "Monitor not found" }, { status: 404 });
    }

    const r = rows[0];
    const monitor: MonitorRecord = {
      id: String(r.id),
      user_id: String(r.user_id),
      name: String(r.name),
      url: String(r.url),
      method: (r.method === "HEAD" ? "HEAD" : "GET") as MonitorMethod,
      expected_status: Number(r.expected_status),
      timeout_ms: Number(r.timeout_ms),
      degraded_threshold_ms: Number(r.degraded_threshold_ms),
      interval_seconds: Number(r.interval_seconds),
      keyword_match: r.keyword_match ? String(r.keyword_match) : null,
      region_label: String(r.region_label || "fra1 · Europe"),
      is_active: Boolean(r.is_active),
      is_public: Boolean(r.is_public),
      last_status: String(r.last_status || "pending") as MonitorStatus,
      last_status_code: r.last_status_code !== null && r.last_status_code !== undefined ? Number(r.last_status_code) : null,
      last_latency_ms: r.last_latency_ms !== null && r.last_latency_ms !== undefined ? Number(r.last_latency_ms) : null,
      last_error: r.last_error ? String(r.last_error) : null,
      last_checked_at: toNullableIsoString(r.last_checked_at),
      created_at: toIsoString(r.created_at),
      updated_at: toIsoString(r.updated_at),
    };

    let simulate: string | null = null;
    try {
      const body = await request.json();
      if (body && typeof body.simulate === "string") {
        simulate = body.simulate;
      }
    } catch {
      // No JSON body is valid for normal check
    }

    const outcome =
      simulate === "down"
        ? await recordProbeResult(monitor, {
            statusCode: 503,
            latencyMs: 2420,
            isUp: false,
            isDegraded: false,
            errorMessage: "Simulated HTTP 503 Service Unavailable (incident & webhook drill)",
          })
        : await runMonitorProbe(monitor);

    return NextResponse.json(outcome);
  } catch (error) {
    console.error("POST /api/monitors/[id]/check error:", error);
    return NextResponse.json({ error: "Probe execution failed" }, { status: 500 });
  }
}
