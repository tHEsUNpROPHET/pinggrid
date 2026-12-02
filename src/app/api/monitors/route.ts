import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getDb } from "@/lib/db";
import { runMonitorProbe } from "@/lib/probe-engine";
import { validateExternalUrl } from "@/lib/ssrf";
import { generateId, toIsoString, toNullableIsoString } from "@/lib/utils";
import type { MonitorMethod, MonitorRecord, MonitorStatus } from "@/lib/types";

const createMonitorSchema = z.object({
  name: z.string().trim().min(2, "Monitor name must be at least 2 characters").max(80),
  url: z.string().trim().min(8, "Enter a valid endpoint URL").max(500),
  method: z.enum(["GET", "HEAD"]).default("GET"),
  expected_status: z.coerce.number().int().min(100).max(599).default(200),
  timeout_ms: z.coerce.number().int().min(1000).max(15000).default(8000),
  degraded_threshold_ms: z.coerce.number().int().min(100).max(15000).default(1200),
  interval_seconds: z.coerce.number().int().min(60).max(86400).default(300),
  keyword_match: z.string().trim().max(120).optional().nullable(),
  region_label: z.string().trim().max(48).default("fra1 · Europe"),
  is_public: z.boolean().default(true),
  run_immediately: z.boolean().default(true),
});

export async function POST(request: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = createMonitorSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid monitor configuration" },
        { status: 400 }
      );
    }

    const urlCheck = validateExternalUrl(parsed.data.url);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      return NextResponse.json({ error: urlCheck.error || "Invalid URL" }, { status: 400 });
    }

    await ensureSchema();
    const sql = getDb();

    // Limit to 25 monitors per account on free tier
    const countRows = (await sql`
      SELECT COUNT(*)::int AS total FROM pg_monitors WHERE user_id = ${session.userId}
    `) as { total: number }[];

    if ((countRows[0]?.total ?? 0) >= 25) {
      return NextResponse.json(
        { error: "Maximum of 25 monitors reached for this workspace." },
        { status: 400 }
      );
    }

    const id = generateId("mon");
    const keyword = parsed.data.keyword_match?.trim() || null;

    const inserted = (await sql`
      INSERT INTO pg_monitors (
        id, user_id, name, url, method, expected_status, timeout_ms, degraded_threshold_ms,
        interval_seconds, keyword_match, region_label, is_active, is_public, last_status
      )
      VALUES (
        ${id},
        ${session.userId},
        ${parsed.data.name},
        ${urlCheck.normalizedUrl},
        ${parsed.data.method},
        ${parsed.data.expected_status},
        ${parsed.data.timeout_ms},
        ${parsed.data.degraded_threshold_ms},
        ${parsed.data.interval_seconds},
        ${keyword},
        ${parsed.data.region_label || "fra1 · Europe"},
        ${true},
        ${parsed.data.is_public},
        ${"pending"}
      )
      RETURNING *
    `) as Record<string, unknown>[];

    const r = inserted[0];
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
      last_status_code: null,
      last_latency_ms: null,
      last_error: null,
      last_checked_at: toNullableIsoString(r.last_checked_at),
      created_at: toIsoString(r.created_at),
      updated_at: toIsoString(r.updated_at),
    };

    let initialProbe = null;
    if (parsed.data.run_immediately) {
      initialProbe = await runMonitorProbe(monitor);
    }

    return NextResponse.json({ monitor, initialProbe }, { status: 201 });
  } catch (error) {
    console.error("POST /api/monitors error:", error);
    return NextResponse.json({ error: "Failed to create monitor" }, { status: 500 });
  }
}
