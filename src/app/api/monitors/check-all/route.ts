import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { runChecksForUser } from "@/lib/probe-engine";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST() {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = checkRateLimit(`probe-all:${session.userId}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Please wait ${rl.retryAfterSeconds}s before running another batch sweep.` },
        { status: 429 }
      );
    }

    const outcomes = await runChecksForUser(session.userId);
    return NextResponse.json({
      checked: outcomes.length,
      up: outcomes.filter((o) => o.check.is_up).length,
      down: outcomes.filter((o) => !o.check.is_up).length,
      outcomes,
    });
  } catch (error) {
    console.error("POST /api/monitors/check-all error:", error);
    return NextResponse.json({ error: "Batch check failed" }, { status: 500 });
  }
}
