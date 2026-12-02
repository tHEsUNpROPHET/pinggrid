import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getDb } from "@/lib/db";
import { slugify, toIsoString } from "@/lib/utils";

const settingsSchema = z.object({
  status_title: z.string().trim().min(2, "Title must be at least 2 characters").max(100),
  status_description: z.string().trim().max(260),
  status_slug: z.string().trim().min(3, "Slug must be at least 3 characters").max(48),
});

export async function PATCH(request: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid status page settings" },
        { status: 400 }
      );
    }

    const cleanSlug = slugify(parsed.data.status_slug);
    if (cleanSlug.length < 3) {
      return NextResponse.json(
        { error: "Status page slug must contain at least 3 letters or numbers." },
        { status: 400 }
      );
    }

    await ensureSchema();
    const sql = getDb();

    const conflict = (await sql`
      SELECT id FROM pg_users WHERE status_slug = ${cleanSlug} AND id <> ${session.userId} LIMIT 1
    `) as { id: string }[];

    if (conflict.length > 0) {
      return NextResponse.json(
        { error: "That public status slug is already taken. Choose another." },
        { status: 409 }
      );
    }

    const updated = (await sql`
      UPDATE pg_users
      SET
        status_title = ${parsed.data.status_title},
        status_description = ${parsed.data.status_description},
        status_slug = ${cleanSlug}
      WHERE id = ${session.userId}
      RETURNING id, email, name, status_slug, status_title, status_description, created_at
    `) as Record<string, unknown>[];

    if (updated.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const row = updated[0];
    return NextResponse.json({
      user: {
        id: String(row.id),
        email: String(row.email),
        name: String(row.name),
        status_slug: String(row.status_slug),
        status_title: String(row.status_title),
        status_description: String(row.status_description),
        created_at: toIsoString(row.created_at),
      },
    });
  } catch (error) {
    console.error("PATCH /api/auth/status-settings error:", error);
    return NextResponse.json({ error: "Failed to update status page settings" }, { status: 500 });
  }
}
