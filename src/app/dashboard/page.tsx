import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { DEMO_EMAIL } from "@/lib/db";
import { getDashboardData } from "@/lib/probe-engine";
import DashboardClient from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getSessionUser();
  if (!session) {
    redirect("/login");
  }

  const data = await getDashboardData(session.userId);
  if (!data) {
    redirect("/login");
  }

  return <DashboardClient initialData={data} isDemo={session.email === DEMO_EMAIL} />;
}
