import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { dispatchWebhooksForEvent } from "@/lib/probe-engine";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = checkRateLimit(`wh-test:${session.userId}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many test dispatches. Wait a moment." }, { status: 429 });
    }

    const { id } = await context.params;
    const sent = await dispatchWebhooksForEvent(
      session.userId,
      "webhook.test",
      { id: "mon_test", name: "PingGrid Alert Pipeline", url: "https://pinggrid.vercel.app/api/health" },
      null,
      id
    );

    if (sent === 0) {
      return NextResponse.json({ error: "Webhook not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, sent });
  } catch (error) {
    console.error("POST /api/webhooks/[id]/test error:", error);
    return NextResponse.json({ error: "Test webhook failed" }, { status: 500 });
  }
}
