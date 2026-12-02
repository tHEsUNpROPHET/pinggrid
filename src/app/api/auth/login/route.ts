import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { ensureSchema, getDb } from "@/lib/db";
import { createSessionToken, SESSION_COOKIE_NAME, sessionCookieOptions } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { toIsoString } from "@/lib/utils";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`login:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many sign-in attempts. Please wait a minute." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid credentials" },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    await ensureSchema();
    const sql = getDb();

    const rows = (await sql`
      SELECT id, email, name, password_hash, status_slug, status_title, status_description, created_at
      FROM pg_users
      WHERE email = ${email}
      LIMIT 1
    `) as Record<string, unknown>[];

    if (rows.length === 0) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const row = rows[0];
    const valid = await bcrypt.compare(parsed.data.password, String(row.password_hash));
    if (!valid) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const user = {
      id: String(row.id),
      email: String(row.email),
      name: String(row.name),
      status_slug: String(row.status_slug),
      status_title: String(row.status_title),
      status_description: String(row.status_description),
      created_at: toIsoString(row.created_at),
    };

    const token = await createSessionToken({ userId: user.id, email: user.email, name: user.name });
    const res = NextResponse.json({ user });
    res.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    return res;
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json({ error: "Sign in failed" }, { status: 500 });
  }
}
