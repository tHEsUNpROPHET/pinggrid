import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getDb } from "@/lib/db";
import { validateExternalUrl } from "@/lib/ssrf";

const updateMonitorSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  url: z.string().trim().min(8).max(500).optional(),
  method: z.enum(["GET", "HEAD"]).optional(),
  expected_status: z.coerce.number().int().min(100).max(599).optional(),
  timeout_ms: z.coerce.number().int().min(1000).max(15000).optional(),
  degraded_threshold_ms: z.coerce.number().int().min(100).max(15000).optional(),
  interval_seconds: z.coerce.number().int().min(60).max(86400).optional(),
  keyword_match: z.string().trim().max(120).nullable().optional(),
  region_label: z.string().trim().max(48).optional(),
  is_active: z.boolean().optional(),
  is_public: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateMonitorSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid monitor update" },
        { status: 400 }
      );
    }

    await ensureSchema();
    const sql = getDb();

    const existing = (await sql`
      SELECT * FROM pg_monitors WHERE id = ${id} AND user_id = ${session.userId} LIMIT 1
    `) as Record<string, unknown>[];

    if (existing.length === 0) {
      return NextResponse.json({ error: "Monitor not found" }, { status: 404 });
    }

    const cur = existing[0];
    let nextUrl = String(cur.url);
    if (parsed.data.url !== undefined) {
      const check = validateExternalUrl(parsed.data.url);
      if (!check.valid || !check.normalizedUrl) {
        return NextResponse.json({ error: check.error || "Invalid URL" }, { status: 400 });
      }
      nextUrl = check.normalizedUrl;
    }

    const nextActive = parsed.data.is_active !== undefined ? parsed.data.is_active : Boolean(cur.is_active);
    const nextStatus = !nextActive
      ? "paused"
      : String(cur.last_status) === "paused"
        ? "pending"
        : String(cur.last_status);

    const nextKeyword =
      parsed.data.keyword_match !== undefined
        ? parsed.data.keyword_match?.trim() || null
        : cur.keyword_match
          ? String(cur.keyword_match)
          : null;

    const updated = (await sql`
      UPDATE pg_monitors
      SET
        name = ${parsed.data.name ?? String(cur.name)},
        url = ${nextUrl},
        method = ${parsed.data.method ?? String(cur.method)},
        expected_status = ${parsed.data.expected_status ?? Number(cur.expected_status)},
        timeout_ms = ${parsed.data.timeout_ms ?? Number(cur.timeout_ms)},
        degraded_threshold_ms = ${parsed.data.degraded_threshold_ms ?? Number(cur.degraded_threshold_ms)},
        interval_seconds = ${parsed.data.interval_seconds ?? Number(cur.interval_seconds)},
        keyword_match = ${nextKeyword},
        region_label = ${parsed.data.region_label ?? String(cur.region_label)},
        is_active = ${nextActive},
        is_public = ${parsed.data.is_public !== undefined ? parsed.data.is_public : Boolean(cur.is_public)},
        last_status = ${nextStatus},
        updated_at = NOW()
      WHERE id = ${id} AND user_id = ${session.userId}
      RETURNING *
    `) as Record<string, unknown>[];

    return NextResponse.json({ monitor: updated[0] });
  } catch (error) {
    console.error("PATCH /api/monitors/[id] error:", error);
    return NextResponse.json({ error: "Failed to update monitor" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    await ensureSchema();
    const sql = getDb();

    const deleted = (await sql`
      DELETE FROM pg_monitors WHERE id = ${id} AND user_id = ${session.userId} RETURNING id
    `) as { id: string }[];

    if (deleted.length === 0) {
      return NextResponse.json({ error: "Monitor not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, id });
  } catch (error) {
    console.error("DELETE /api/monitors/[id] error:", error);
    return NextResponse.json({ error: "Failed to delete monitor" }, { status: 500 });
  }
}
