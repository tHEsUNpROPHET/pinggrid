import { NextResponse } from "next/server";
import { runScheduledGlobalChecks } from "@/lib/probe-engine";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = request.headers.get("authorization");
      if (authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: "Unauthorized cron trigger" }, { status: 401 });
      }
    }

    const summary = await runScheduledGlobalChecks(30);
    return NextResponse.json({
      ok: true,
      ...summary,
      executed_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("GET /api/cron/check error:", error);
    return NextResponse.json({ error: "Scheduled check worker failed" }, { status: 500 });
  }
}
