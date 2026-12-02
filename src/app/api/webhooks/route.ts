import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getDb } from "@/lib/db";
import { validateExternalUrl } from "@/lib/ssrf";
import { generateId, maskSecret, toIsoString } from "@/lib/utils";

const createWebhookSchema = z.object({
  name: z.string().trim().min(2, "Webhook name is required").max(80),
  url: z.string().trim().min(8, "Enter a valid webhook URL").max(500),
  events: z.array(z.enum(["monitor.down", "monitor.recovered"])).min(1).default(["monitor.down", "monitor.recovered"]),
});

export async function POST(request: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = createWebhookSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid webhook configuration" },
        { status: 400 }
      );
    }

    const urlCheck = validateExternalUrl(parsed.data.url);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      return NextResponse.json({ error: urlCheck.error || "Invalid webhook URL" }, { status: 400 });
    }

    await ensureSchema();
    const sql = getDb();

    const id = generateId("whk");
    const secret = `whsec_${crypto.randomBytes(16).toString("hex")}`;
    const eventsStr = parsed.data.events.join(",");

    const inserted = (await sql`
      INSERT INTO pg_webhooks (id, user_id, name, url, secret, is_active, events)
      VALUES (${id}, ${session.userId}, ${parsed.data.name}, ${urlCheck.normalizedUrl}, ${secret}, ${true}, ${eventsStr})
      RETURNING id, user_id, name, url, secret, is_active, events, created_at
    `) as Record<string, unknown>[];

    const row = inserted[0];
    return NextResponse.json(
      {
        webhook: {
          id: String(row.id),
          user_id: String(row.user_id),
          name: String(row.name),
          url: String(row.url),
          secret_masked: maskSecret(secret),
          is_active: Boolean(row.is_active),
          events: parsed.data.events,
          created_at: toIsoString(row.created_at),
        },
        signing_secret: secret,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/webhooks error:", error);
    return NextResponse.json({ error: "Failed to create webhook" }, { status: 500 });
  }
}
