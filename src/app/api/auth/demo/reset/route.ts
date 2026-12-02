import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { DEMO_EMAIL, resetDemoUserData } from "@/lib/db";

export async function POST() {
  try {
    const session = await getSessionUser();
    if (!session || session.email !== DEMO_EMAIL) {
      return NextResponse.json({ error: "Demo reset is only available in Demo Workspace." }, { status: 403 });
    }
    const user = await resetDemoUserData();
    return NextResponse.json({ ok: true, user });
  } catch (error) {
    console.error("POST /api/auth/demo/reset error:", error);
    return NextResponse.json({ error: "Failed to reset demo data" }, { status: 500 });
  }
}
