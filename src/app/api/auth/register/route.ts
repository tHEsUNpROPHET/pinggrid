import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { ensureSchema, getDb } from "@/lib/db";
import { createSessionToken, SESSION_COOKIE_NAME, sessionCookieOptions } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { generateId, slugify, toIsoString } from "@/lib/utils";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Enter a valid email address").max(160),
  password: z.string().min(6, "Password must be at least 6 characters").max(128),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`register:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please try again shortly." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const { name, password } = parsed.data;

    await ensureSchema();
    const sql = getDb();

    const existing = (await sql`
      SELECT id FROM pg_users WHERE email = ${email} LIMIT 1
    `) as { id: string }[];

    if (existing.length > 0) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const id = generateId("usr");
    const passwordHash = await bcrypt.hash(password, 10);
    const baseSlug = slugify(name) || "workspace";
    const statusSlug = `${baseSlug}-${id.slice(-5)}`;

    const inserted = (await sql`
      INSERT INTO pg_users (id, email, name, password_hash, status_slug, status_title, status_description)
      VALUES (
        ${id},
        ${email},
        ${name},
        ${passwordHash},
        ${statusSlug},
        ${`${name} Status`},
        ${"Real-time HTTP uptime, response latency, and incident telemetry."}
      )
      RETURNING id, email, name, status_slug, status_title, status_description, created_at
    `) as Record<string, unknown>[];

    const user = {
      id: String(inserted[0].id),
      email: String(inserted[0].email),
      name: String(inserted[0].name),
      status_slug: String(inserted[0].status_slug),
      status_title: String(inserted[0].status_title),
      status_description: String(inserted[0].status_description),
      created_at: toIsoString(inserted[0].created_at),
    };

    const token = await createSessionToken({ userId: user.id, email: user.email, name: user.name });
    const res = NextResponse.json({ user }, { status: 201 });
    res.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    return res;
  } catch (error) {
    console.error("POST /api/auth/register error:", error);
    return NextResponse.json({ error: "Registration failed" }, { status: 500 });
  }
}
