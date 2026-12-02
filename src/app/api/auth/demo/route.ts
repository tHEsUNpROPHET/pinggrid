import { NextResponse } from "next/server";
import { ensureDemoUserWithSeedData } from "@/lib/db";
import { createSessionToken, SESSION_COOKIE_NAME, sessionCookieOptions } from "@/lib/auth";

export async function POST() {
  try {
    const user = await ensureDemoUserWithSeedData();
    const token = await createSessionToken({ userId: user.id, email: user.email, name: user.name });
    const res = NextResponse.json({ user });
    res.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    return res;
  } catch (error) {
    console.error("POST /api/auth/demo error:", error);
    return NextResponse.json({ error: "Could not start demo workspace" }, { status: 500 });
  }
}
