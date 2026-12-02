import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getDb } from "@/lib/db";
import { escapeCsvCell, toIsoString } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(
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

    const monitorRows = (await sql`
      SELECT id, name, url FROM pg_monitors WHERE id = ${id} AND user_id = ${session.userId} LIMIT 1
    `) as { id: string; name: string; url: string }[];

    if (monitorRows.length === 0) {
      return NextResponse.json({ error: "Monitor not found" }, { status: 404 });
    }

    const checks = (await sql`
      SELECT checked_at, status_code, latency_ms, is_up, is_degraded, error_message
      FROM pg_checks
      WHERE monitor_id = ${id}
      ORDER BY checked_at DESC
      LIMIT 240
    `) as Record<string, unknown>[];

    const header = ["Checked At (UTC)", "Monitor", "URL", "Status", "HTTP Code", "Latency (ms)", "Error"];
    const lines = [header.map(escapeCsvCell).join(",")];

    for (const c of checks) {
      const state = !c.is_up ? "DOWN" : c.is_degraded ? "DEGRADED" : "UP";
      lines.push(
        [
          toIsoString(c.checked_at),
          monitorRows[0].name,
          monitorRows[0].url,
          state,
          c.status_code ?? "",
          c.latency_ms,
          c.error_message ?? "",
        ]
          .map((v) => escapeCsvCell(v as string | number | null))
          .join(",")
      );
    }

    const safeName = monitorRows[0].name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return new NextResponse(lines.join("\r\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="pinggrid-${safeName || id}-checks.csv"`,
      },
    });
  } catch (error) {
    console.error("GET /api/monitors/[id]/export error:", error);
    return NextResponse.json({ error: "CSV export failed" }, { status: 500 });
  }
}
