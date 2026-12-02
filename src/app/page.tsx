import Link from "next/link";
import { ArrowUpRight, CheckCircle2, ShieldCheck, Terminal, Webhook } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { DEMO_STATUS_SLUG, ensureDemoUserWithSeedData } from "@/lib/db";
import { getPublicStatusPageData, type PublicStatusPayload } from "@/lib/probe-engine";
import Navbar from "@/components/Navbar";
import HomeHeroActions from "@/components/HomeHeroActions";
import HeartbeatStrip from "@/components/HeartbeatStrip";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getSessionUser();

  let liveSpecimen: PublicStatusPayload | null = null;
  if (process.env.DATABASE_URL || process.env.POSTGRES_URL) {
    try {
      await ensureDemoUserWithSeedData();
      liveSpecimen = await getPublicStatusPageData(DEMO_STATUS_SLUG);
    } catch {
      liveSpecimen = null;
    }
  }

  return (
    <div className="min-h-screen bg-[#0B0C0F] text-[#F2F4F8]">
      <Navbar
        initialUser={
          session ? { id: session.userId, email: session.email, name: session.name } : null
        }
      />

      {/* Asymmetric 7/5 Industrial Telemetry Hero */}
      <section className="border-b border-[#232732]">
        <div className="mx-auto grid max-w-7xl grid-cols-1 divide-y divide-[#232732] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Left 7 Columns */}
          <div className="flex flex-col justify-between px-4 py-12 sm:px-6 lg:col-span-7 lg:py-16 lg:pr-10">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-emerald-400">
                HTTP Telemetry · Cron Probes · Public Status Pages
              </p>
              <h1 className="mt-4 text-4xl font-semibold tracking-[-0.03em] leading-[1.02] text-[#F2F4F8] sm:text-5xl">
                Know when an API degrades before your users do.
              </h1>
              <p className="mt-5 max-w-xl text-sm leading-relaxed text-[#8B92A3] sm:text-base">
                PingGrid runs server-side HTTP health probes on your schedule, records P50/P95 response
                latencies in PostgreSQL, opens and resolves incidents automatically, dispatches
                HMAC-SHA256 webhook alerts, and publishes a clean zero-login status page.
              </p>

              <HomeHeroActions
                initialUser={
                  session ? { id: session.userId, email: session.email, name: session.name } : null
                }
              />
            </div>

            {/* Technical Proof Row */}
            <div className="mt-12 grid grid-cols-3 divide-x divide-[#232732] border-t border-[#232732] pt-6">
              <div className="pr-4">
                <p className="font-mono text-lg font-semibold tabular-nums text-[#F2F4F8]">P50 / P95</p>
                <p className="mt-0.5 text-xs text-[#70788B]">Latency percentiles</p>
              </div>
              <div className="px-4">
                <p className="font-mono text-lg font-semibold tabular-nums text-[#F2F4F8]">HMAC-256</p>
                <p className="mt-0.5 text-xs text-[#70788B]">Signed alert webhooks</p>
              </div>
              <div className="pl-4">
                <p className="font-mono text-lg font-semibold tabular-nums text-emerald-400">SSRF Safe</p>
                <p className="mt-0.5 text-xs text-[#70788B]">Private IP blocklist</p>
              </div>
            </div>
          </div>

          {/* Right 5 Columns: Live Telemetry Specimen */}
          <div className="bg-[#0E1015] px-4 py-10 sm:px-6 lg:col-span-5 lg:py-12">
            <div className="flex items-center justify-between border-b border-[#232732] pb-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#70788B]">
                  Live Telemetry Specimen
                </p>
                <p className="mt-0.5 text-sm font-semibold text-[#F2F4F8]">
                  {liveSpecimen?.title ?? "Production Portfolio Stack"}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] uppercase text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                {liveSpecimen?.overall_uptime_24h !== null && liveSpecimen?.overall_uptime_24h !== undefined
                  ? `${liveSpecimen.overall_uptime_24h.toFixed(2)}%`
                  : "Operational"}
              </span>
            </div>

            <div className="mt-3 divide-y divide-[#1E222C] rounded-md border border-[#232732] bg-[#121419]">
              {(liveSpecimen?.monitors ?? []).slice(0, 5).map((m) => (
                <div key={m.id} className="px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          m.last_status === "down"
                            ? "bg-rose-500"
                            : m.last_status === "degraded"
                              ? "bg-amber-400"
                              : "bg-emerald-400"
                        }`}
                      />
                      <span className="truncate text-xs font-medium text-[#F2F4F8]">{m.name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 font-mono text-[11px] tabular-nums">
                      <span className="text-[#8B92A3]">{m.last_latency_ms ?? "—"}ms</span>
                      <span className="text-emerald-400">
                        {m.uptime_24h !== null ? `${m.uptime_24h.toFixed(1)}%` : "—"}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2">
                    <HeartbeatStrip checks={m.recent_checks} slots={24} heightClass="h-3.5" />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between font-mono text-[11px] text-[#70788B]">
              <span>Live PostgreSQL checks</span>
              <Link
                href="/status/portfolio-stack-demo"
                className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
              >
                /status/portfolio-stack-demo
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Architectural 3-Column Engineering Ledger */}
      <section className="border-b border-[#232732]">
        <div className="mx-auto grid max-w-7xl grid-cols-1 divide-y divide-[#232732] md:grid-cols-3 md:divide-x md:divide-y-0">
          <div className="px-4 py-10 sm:px-6">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-emerald-400">
                01 / Probe Engine
              </span>
              <ShieldCheck className="h-4 w-4 text-[#666E80]" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-[#F2F4F8]">
              SSRF-Guarded HTTP Health Checks
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#8B92A3]">
              Every probe validates public hostnames against RFC-1918, loopback, and cloud metadata
              blocklists before executing timed <code className="font-mono text-[#C8CEDB]">GET</code>/
              <code className="font-mono text-[#C8CEDB]">HEAD</code> requests with status-code and
              optional response-body keyword assertions.
            </p>
          </div>

          <div className="px-4 py-10 sm:px-6">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-emerald-400">
                02 / Incident State Machine
              </span>
              <Terminal className="h-4 w-4 text-[#666E80]" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-[#F2F4F8]">
              Auto-Open, Auto-Resolve &amp; Outage Drills
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#8B92A3]">
              Consecutive status transitions are tracked transactionally in Neon PostgreSQL: failed
              probes open incidents with exact error diagnostics, and the first healthy probe resolves
              them with computed outage duration.
            </p>
          </div>

          <div className="px-4 py-10 sm:px-6">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-emerald-400">
                03 / Alerting &amp; Status
              </span>
              <Webhook className="h-4 w-4 text-[#666E80]" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-[#F2F4F8]">
              HMAC-Signed Webhooks &amp; Public Status
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#8B92A3]">
              Outbound alerts include <code className="font-mono text-[#C8CEDB]">X-PingGrid-Signature</code>{" "}
              HMAC-SHA256 digests and full delivery logs, paired with a customizable read-only{" "}
              <code className="font-mono text-[#C8CEDB]">/status/[slug]</code> page and scheduled{" "}
              <code className="font-mono text-[#C8CEDB]">/api/cron/check</code> worker.
            </p>
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-xs text-[#666E80] sm:px-6">
        <p>PingGrid · Built by Wojciech Kozłowski</p>
        <div className="flex items-center gap-5 font-mono text-[11px]">
          <Link href="/status/portfolio-stack-demo" className="hover:text-emerald-400">
            Status Demo
          </Link>
          <a href="/api/health" target="_blank" rel="noreferrer" className="hover:text-emerald-400">
            API Health
          </a>
          <Link href="/login" className="hover:text-emerald-400">
            Sign In
          </Link>
        </div>
      </footer>
    </div>
  );
}
