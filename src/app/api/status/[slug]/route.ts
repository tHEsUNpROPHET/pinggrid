import { NextResponse } from "next/server";
import { DEMO_STATUS_SLUG, ensureDemoUserWithSeedData } from "@/lib/db";
import { getPublicStatusPageData } from "@/lib/probe-engine";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    if (slug === DEMO_STATUS_SLUG) {
      await ensureDemoUserWithSeedData();
    }

    const data = await getPublicStatusPageData(slug);
    if (!data) {
      return NextResponse.json({ error: "Status page not found" }, { status: 404 });
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("GET /api/status/[slug] error:", error);
    return NextResponse.json({ error: "Failed to load status page" }, { status: 500 });
  }
}
