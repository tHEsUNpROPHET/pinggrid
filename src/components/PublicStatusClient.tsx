"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  XCircle,
} from "lucide-react";
import type { PublicStatusPayload } from "@/lib/probe-engine";
import { PingGridLogo } from "./Navbar";
import HeartbeatStrip from "./HeartbeatStrip";
import { FleetLatencyComparisonChart } from "./LatencyChart";
import { formatDuration, formatRelativeTime } from "@/lib/utils";

export default function PublicStatusClient({
  initialData,
}: {
  initialData: PublicStatusPayload;
}) {
  const [data, setData] = useState<PublicStatusPayload>(initialData);
  const [refreshing, setRefreshing] = useState(false);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const res = await fetch(`/api/status/${encodeURIComponent(data.slug)}`, { cache: "no-store" });
      if (res.ok) {
        const fresh = (await res.json()) as PublicStatusPayload;
        setData(fresh);
      }
    } finally {
      setRefreshing(false);
    }
  }

  const bannerConfig = {
    operational: {
      border: "border-emerald-500/30",
      bg: "bg-emerald-500/[0.07]",
      text: "text-emerald-300",
      label: "All Systems Operational",
      icon: CheckCircle2,
    },
    degraded: {
      border: "border-amber-500/30",
      bg: "bg-amber-500/[0.08]",
      text: "text-amber-300",
      label: "Degraded Response Latency Detected",
      icon: AlertTriangle,
    },
    outage: {
      border: "border-rose-500/35",
      bg: "bg-rose-500/[0.08]",
      text: "text-rose-300",
      label: "Active Service Disruption",
      icon: XCircle,
    },
    empty: {
      border: "border-[#232732]",
      bg: "bg-[#121419]",
      text: "text-[#8B92A3]",
      label: "No Public Monitors Configured",
      icon: Clock,
    },
  }[data.overall_status];

  const BannerIcon = bannerConfig.icon;

  return (
    <div className="min-h-screen bg-[#0B0C0F] text-[#F2F4F8]">
      <header className="border-b border-[#232732] bg-[#0B0C0F]/95">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/">
              <PingGridLogo />
            </Link>
            <span className="text-[#2E3444]">/</span>
            <span className="font-mono text-xs text-[#8B92A3]">status/{data.slug}</span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#232732] bg-[#121419] px-3 py-1.5 text-xs font-medium text-[#C8CEDB] transition-colors hover:border-[#343B4C] hover:text-[#F2F4F8] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <Link
              href="/dashboard"
              className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-[#07140F] transition-colors hover:bg-emerald-400"
            >
              Open Console
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="mb-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-emerald-400">
            Live Public Status Page
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-[#F2F4F8] sm:text-3xl">
            {data.title}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#8B92A3]">{data.description}</p>
        </div>

        {/* Overall Status Banner */}
        <div
          className={`flex flex-col justify-between gap-4 rounded-lg border px-5 py-4 sm:flex-row sm:items-center ${bannerConfig.border} ${bannerConfig.bg}`}
        >
          <div className="flex items-center gap-3">
            <BannerIcon className={`h-5 w-5 shrink-0 ${bannerConfig.text}`} />
            <div>
              <p className={`text-sm font-semibold ${bannerConfig.text}`}>{bannerConfig.label}</p>
              <p className="font-mono text-[11px] text-[#8B92A3]" suppressHydrationWarning>
                Snapshot refreshed {formatRelativeTime(data.generated_at)} · {data.monitors.length} public services
              </p>
            </div>
          </div>

          <div className="flex items-center gap-6 border-t border-white/10 pt-3 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B92A3]">24h Uptime</p>
              <p className="font-mono text-lg font-semibold tabular-nums text-[#F2F4F8]">
                {data.overall_uptime_24h !== null ? `${data.overall_uptime_24h.toFixed(2)}%` : "—"}
              </p>
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B92A3]">Avg Response</p>
              <p className="font-mono text-lg font-semibold tabular-nums text-[#F2F4F8]">
                {data.avg_latency_ms !== null ? `${data.avg_latency_ms} ms` : "—"}
              </p>
            </div>
          </div>
        </div>

        {/* Monitored Services */}
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8B92A3]">
              01 / Monitored Endpoints
            </h2>
            <span className="font-mono text-[11px] text-[#70788B]">
              Hover any bar for check latency &amp; HTTP status
            </span>
          </div>

          <div className="divide-y divide-[#232732] overflow-hidden rounded-lg border border-[#232732] bg-[#121419]">
            {data.monitors.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-[#8B92A3]">
                No public monitors are published for this status page yet.
              </div>
            ) : (
              data.monitors.map((m) => {
                const statusBadge =
                  !m.is_active || m.last_status === "paused"
                    ? { text: "Paused", cls: "text-[#8B92A3] bg-[#1A1E27] border-[#2C3240]" }
                    : m.last_status === "down"
                      ? { text: "Outage", cls: "text-rose-300 bg-rose-500/10 border-rose-500/30" }
                      : m.last_status === "degraded"
                        ? { text: "Degraded", cls: "text-amber-300 bg-amber-500/10 border-amber-500/30" }
                        : { text: "Operational", cls: "text-emerald-300 bg-emerald-500/10 border-emerald-500/30" };

                return (
                  <div key={m.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2.5">
                          <h3 className="truncate text-sm font-medium text-[#F2F4F8]">{m.name}</h3>
                          <span
                            className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${statusBadge.cls}`}
                          >
                            {statusBadge.text}
                          </span>
                        </div>
                        <a
                          href={m.url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-[#70788B] hover:text-emerald-400"
                        >
                          {m.url}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>

                      <div className="flex items-center gap-5 font-mono text-xs tabular-nums">
                        <div className="text-right">
                          <span className="block text-[10px] uppercase text-[#70788B]">Uptime</span>
                          <span className="font-semibold text-[#F2F4F8]">
                            {m.uptime_24h !== null ? `${m.uptime_24h.toFixed(2)}%` : "—"}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="block text-[10px] uppercase text-[#70788B]">P50 / P95</span>
                          <span className="text-[#C8CEDB]">
                            {m.p50_latency_ms ?? "—"} / {m.p95_latency_ms ?? "—"} ms
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3">
                      <HeartbeatStrip checks={m.recent_checks} slots={32} heightClass="h-6" />
                      <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-[#666E80]">
                        <span>32 probes ago</span>
                        <span suppressHydrationWarning>Last checked {formatRelativeTime(m.last_checked_at)}</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Latency Comparison */}
        {data.monitors.length > 0 && (
          <section className="mt-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8B92A3]">
                02 / Response Latency Distribution (P50 vs P95)
              </h2>
              <div className="flex items-center gap-4 font-mono text-[11px] text-[#8B92A3]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" /> P50 Median
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-slate-500" /> P95 Tail
                </span>
              </div>
            </div>
            <div className="rounded-lg border border-[#232732] bg-[#121419] p-5">
              <FleetLatencyComparisonChart monitors={data.monitors} />
            </div>
          </section>
        )}

        {/* Incident Timeline */}
        <section className="mt-8">
          <h2 className="mb-3 font-mono text-[11px] uppercase tracking-[0.12em] text-[#8B92A3]">
            03 / Incident History
          </h2>
          <div className="divide-y divide-[#232732] rounded-lg border border-[#232732] bg-[#121419]">
            {data.incidents.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-[#8B92A3]">
                No incidents recorded across published endpoints.
              </div>
            ) : (
              data.incidents.map((inc) => (
                <div key={inc.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${
                          inc.status === "open"
                            ? "border-rose-500/35 bg-rose-500/10 text-rose-300"
                            : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        }`}
                      >
                        {inc.status}
                      </span>
                      <h3 className="text-sm font-medium text-[#F2F4F8]">{inc.title}</h3>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-[#8B92A3]">
                      Duration: {formatDuration(inc.duration_seconds)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#8B92A3]">{inc.cause}</p>
                  <p className="mt-1.5 font-mono text-[10px] text-[#666E80]" suppressHydrationWarning>
                    Started {new Date(inc.started_at).toISOString().replace("T", " ").slice(0, 16)} UTC
                    {inc.resolved_at
                      ? ` · Resolved ${new Date(inc.resolved_at).toISOString().replace("T", " ").slice(0, 16)} UTC`
                      : " · Ongoing"}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>

        <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-[#232732] pt-6 text-xs text-[#666E80]">
          <span>Powered by PingGrid · Built by Wojciech Kozłowski</span>
          <Link href="/" className="font-mono text-[#8B92A3] hover:text-emerald-400">
            pinggrid.vercel.app
          </Link>
        </footer>
      </main>
    </div>
  );
}
