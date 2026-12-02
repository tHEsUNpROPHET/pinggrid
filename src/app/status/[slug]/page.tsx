import { notFound } from "next/navigation";
import { DEMO_STATUS_SLUG, ensureDemoUserWithSeedData } from "@/lib/db";
import { getPublicStatusPageData } from "@/lib/probe-engine";
import PublicStatusClient from "@/components/PublicStatusClient";

export const dynamic = "force-dynamic";

export default async function PublicStatusPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  if (slug === DEMO_STATUS_SLUG) {
    await ensureDemoUserWithSeedData();
  }

  const data = await getPublicStatusPageData(slug);
  if (!data) {
    notFound();
  }

  return <PublicStatusClient initialData={data} />;
}
