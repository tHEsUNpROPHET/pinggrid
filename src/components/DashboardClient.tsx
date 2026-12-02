"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  LogOut,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Trash2,
  XCircle,
} from "lucide-react";
import type { DashboardPayload, MonitorSummary } from "@/lib/types";
import { PingGridLogo } from "./Navbar";
import HeartbeatStrip from "./HeartbeatStrip";
import { FleetLatencyComparisonChart, MonitorLatencyAreaChart } from "./LatencyChart";
import MonitorModal from "./MonitorModal";
import { formatDuration, formatRelativeTime } from "@/lib/utils";

type NavTab = "monitors" | "analytics" | "incidents" | "webhooks" | "status";

export default function DashboardClient({
  initialData,
  isDemo,
}: {
  initialData: DashboardPayload;
  isDemo: boolean;
}) {
  const router = useRouter();
  const [data, setData] = useState<DashboardPayload>(initialData);
  const [activeTab, setActiveTab] = useState<NavTab>("monitors");
  const [selectedMonitorId, setSelectedMonitorId] = useState<string | null>(
    initialData.monitors[0]?.id ?? null
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "up" | "degraded" | "down" | "paused">("all");

  // Modal & Action states
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingMonitor, setEditingMonitor] = useState<MonitorSummary | null>(null);
  const [checkingAll, setCheckingAll] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [simulatingId, setSimulatingId] = useState<string | null>(null);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Webhook form state
  const [whName, setWhName] = useState("");
  const [whUrl, setWhUrl] = useState("");
  const [whCreating, setWhCreating] = useState(false);
  const [newWebhookSecret, setNewWebhookSecret] = useState<{ webhookId: string; secret: string } | null>(null);
  const [testingWhId, setTestingWhId] = useState<string | null>(null);
  const [confirmDeleteMonitorId, setConfirmDeleteMonitorId] = useState<string | null>(null);
  const [confirmDeleteWebhookId, setConfirmDeleteWebhookId] = useState<string | null>(null);

  // Status page settings form state
  const [statusTitle, setStatusTitle] = useState(initialData.user.status_title);
  const [statusDesc, setStatusDesc] = useState(initialData.user.status_description);
  const [statusSlug, setStatusSlug] = useState(initialData.user.status_slug);
  const [savingStatus, setSavingStatus] = useState(false);

  function showToast(type: "ok" | "err", text: string) {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }

  async function refreshDashboard(preferredSelectId?: string) {
    const res = await fetch("/api/dashboard", { cache: "no-store" });
    if (!res.ok) return;
    const fresh = (await res.json()) as DashboardPayload;
    setData(fresh);
    setStatusTitle(fresh.user.status_title);
    setStatusDesc(fresh.user.status_description);
    setStatusSlug(fresh.user.status_slug);

    if (preferredSelectId && fresh.monitors.some((m) => m.id === preferredSelectId)) {
      setSelectedMonitorId(preferredSelectId);
    } else if (selectedMonitorId && !fresh.monitors.some((m) => m.id === selectedMonitorId)) {
      setSelectedMonitorId(fresh.monitors[0]?.id ?? null);
    } else if (!selectedMonitorId && fresh.monitors[0]) {
      setSelectedMonitorId(fresh.monitors[0].id);
    }
  }

  async function handleRunAllChecks() {
    setCheckingAll(true);
    try {
      const res = await fetch("/api/monitors/check-all", { method: "POST" });
      const body = await res.json();
      if (!res.ok) {
        showToast("err", body.error || "Batch sweep failed");
        return;
      }
      await refreshDashboard();
      showToast("ok", `Completed live HTTP sweep: ${body.up}/${body.checked} operational.`);
    } catch {
      showToast("err", "Network error while probing fleet");
    } finally {
      setCheckingAll(false);
    }
  }

  async function handleRunSingleCheck(monitor: MonitorSummary) {
    setCheckingId(monitor.id);
    try {
      const res = await fetch(`/api/monitors/${monitor.id}/check`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) {
        showToast("err", body.error || "Check failed");
        return;
      }
      await refreshDashboard(monitor.id);
      if (body.incidentResolved) {
        showToast(
          "ok",
          `${monitor.name} recovered (${body.check.latency_ms}ms) — incident auto-resolved.`
        );
      } else if (body.check.is_up) {
        showToast(
          "ok",
          `${monitor.name}: HTTP ${body.check.status_code} in ${body.check.latency_ms}ms.`
        );
      } else {
        showToast("err", `${monitor.name} failed: ${body.check.error_message || "Unreachable"}`);
      }
    } finally {
      setCheckingId(null);
    }
  }

  async function handleSimulateOutage(monitor: MonitorSummary) {
    setSimulatingId(monitor.id);
    try {
      const res = await fetch(`/api/monitors/${monitor.id}/check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ simulate: "down" }),
      });
      const body = await res.json();
      if (!res.ok) {
        showToast("err", body.error || "Could not run outage drill");
        return;
      }
      await refreshDashboard(monitor.id);
      showToast(
        "err",
        `Outage simulated on ${monitor.name}: incident opened${
          body.alertsSent > 0 ? ` & ${body.alertsSent} webhook alert(s) dispatched` : ""
        }. Click "Re-probe & Auto-Resolve" to verify automatic recovery.`
      );
    } finally {
      setSimulatingId(null);
    }
  }

  async function handleToggleActive(monitor: MonitorSummary) {
    const res = await fetch(`/api/monitors/${monitor.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !monitor.is_active }),
    });
    if (res.ok) {
      await refreshDashboard(monitor.id);
      showToast("ok", `${monitor.name} ${monitor.is_active ? "paused" : "resumed"}.`);
    }
  }

  async function handleTogglePublic(monitor: MonitorSummary) {
    const res = await fetch(`/api/monitors/${monitor.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_public: !monitor.is_public }),
    });
    if (res.ok) {
      await refreshDashboard(monitor.id);
    }
  }

  async function handleDeleteMonitor(monitor: MonitorSummary) {
    if (confirmDeleteMonitorId !== monitor.id) {
      setConfirmDeleteMonitorId(monitor.id);
      window.setTimeout(() => {
        setConfirmDeleteMonitorId((cur) => (cur === monitor.id ? null : cur));
      }, 4000);
      return;
    }
    setConfirmDeleteMonitorId(null);
    const res = await fetch(`/api/monitors/${monitor.id}`, { method: "DELETE" });
    if (res.ok) {
      await refreshDashboard();
      showToast("ok", `Deleted monitor "${monitor.name}".`);
    }
  }

  async function handleCreateWebhook(e: React.FormEvent) {
    e.preventDefault();
    setWhCreating(true);
    setNewWebhookSecret(null);
    try {
      const res = await fetch("/api/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: whName.trim(),
          url: whUrl.trim(),
          events: ["monitor.down", "monitor.recovered"],
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        showToast("err", body.error || "Could not add webhook");
        return;
      }
      setWhName("");
      setWhUrl("");
      setNewWebhookSecret(
        body.signing_secret && body.webhook?.id
          ? { webhookId: body.webhook.id, secret: body.signing_secret }
          : null
      );
      await refreshDashboard();
      showToast("ok", "Webhook destination added with HMAC-SHA256 signing secret.");
    } finally {
      setWhCreating(false);
    }
  }

  async function handleTestWebhook(id: string) {
    setTestingWhId(id);
    try {
      const res = await fetch(`/api/webhooks/${id}/test`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) {
        showToast("err", body.error || "Test dispatch failed");
        return;
      }
      await refreshDashboard();
      showToast("ok", "Signed test payload dispatched — see delivery log below.");
    } finally {
      setTestingWhId(null);
    }
  }

  async function handleDeleteWebhook(id: string) {
    if (confirmDeleteWebhookId !== id) {
      setConfirmDeleteWebhookId(id);
      window.setTimeout(() => {
        setConfirmDeleteWebhookId((cur) => (cur === id ? null : cur));
      }, 4000);
      return;
    }
    setConfirmDeleteWebhookId(null);
    const res = await fetch(`/api/webhooks/${id}`, { method: "DELETE" });
    if (res.ok) {
      setNewWebhookSecret((cur) => (cur?.webhookId === id ? null : cur));
      await refreshDashboard();
      showToast("ok", "Webhook removed.");
    }
  }

  async function handleSaveStatusSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingStatus(true);
    try {
      const res = await fetch("/api/auth/status-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status_title: statusTitle,
          status_description: statusDesc,
          status_slug: statusSlug,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        showToast("err", body.error || "Could not save status page settings");
        return;
      }
      await refreshDashboard();
      showToast("ok", "Public status page settings saved.");
    } finally {
      setSavingStatus(false);
    }
  }

  async function handleResetDemo() {
    setResettingDemo(true);
    try {
      const res = await fetch("/api/auth/demo/reset", { method: "POST" });
      if (res.ok) {
        await refreshDashboard();
        showToast("ok", "Demo fleet restored with fresh portfolio monitors & 24h telemetry.");
      }
    } finally {
      setResettingDemo(false);
    }
  }

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.dispatchEvent(new Event("pg-auth-changed"));
    router.push("/");
    router.refresh();
  }

  function copyText(key: string, text: string) {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  }

  const filteredMonitors = useMemo(() => {
    return data.monitors.filter((m) => {
      if (statusFilter !== "all") {
        const effStatus = !m.is_active ? "paused" : m.last_status;
        if (effStatus !== statusFilter) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return m.name.toLowerCase().includes(q) || m.url.toLowerCase().includes(q);
      }
      return true;
    });
  }, [data.monitors, searchQuery, statusFilter]);

  const selectedMonitor = useMemo(() => {
    return (
      data.monitors.find((m) => m.id === selectedMonitorId) ??
      filteredMonitors[0] ??
      data.monitors[0] ??
      null
    );
  }, [data.monitors, filteredMonitors, selectedMonitorId]);

  const publicStatusUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/status/${data.user.status_slug}`
      : `/status/${data.user.status_slug}`;

  const navItems: { id: NavTab; label: string; icon: typeof Radio; badge?: number }[] = [
    { id: "monitors", label: "Monitors", icon: Radio, badge: data.stats.total_monitors },
    { id: "analytics", label: "Latency & SLA", icon: BarChart3 },
    {
      id: "incidents",
      label: "Incidents",
      icon: AlertTriangle,
      badge: data.stats.open_incidents > 0 ? data.stats.open_incidents : undefined,
    },
    { id: "webhooks", label: "Webhooks & Alerts", icon: Bell, badge: data.webhooks.length },
    { id: "status", label: "Public Status Page", icon: Globe },
  ];

  return (
    <div className="flex min-h-screen bg-[#0B0C0F] text-[#F2F4F8]">
      {/* Left Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col justify-between overflow-y-auto border-r border-[#232732] bg-[#0E1015] lg:flex">
        <div>
          <div className="flex h-14 items-center justify-between border-b border-[#232732] px-4">
            <Link href="/">
              <PingGridLogo />
            </Link>
            <span className="rounded border border-[#232732] bg-[#121419] px-1.5 py-0.5 font-mono text-[10px] text-[#8B92A3]">
              v1.0
            </span>
          </div>

          <div className="p-3">
            <p className="mb-2 px-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#666E80]">
              Telemetry Console
            </p>
            <nav className="space-y-0.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      window.scrollTo({ top: 0, behavior: "instant" });
                    }}
                    className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                      active
                        ? "bg-emerald-500/12 text-emerald-300"
                        : "text-[#8B92A3] hover:bg-[#161922] hover:text-[#F2F4F8]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className={`h-3.5 w-3.5 ${active ? "text-emerald-400" : "text-[#666E80]"}`} />
                      {item.label}
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                          item.id === "incidents" && data.stats.open_incidents > 0
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-[#1A1E28] text-[#8B92A3]"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="mt-6 border-t border-[#232732] pt-4">
              <p className="mb-2 px-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#666E80]">
                Public Endpoints
              </p>
              <div className="space-y-1">
                <Link
                  href={`/status/${data.user.status_slug}`}
                  target="_blank"
                  className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs text-[#8B92A3] transition-colors hover:bg-[#161922] hover:text-[#F2F4F8]"
                >
                  <span className="truncate">Open Status Page</span>
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </Link>
                <button
                  type="button"
                  onClick={() => copyText("sidebar-status", publicStatusUrl)}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs text-[#8B92A3] transition-colors hover:bg-[#161922] hover:text-[#F2F4F8]"
                >
                  <span>{copiedKey === "sidebar-status" ? "Copied Link!" : "Copy Status URL"}</span>
                  {copiedKey === "sidebar-status" ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
                <a
                  href="/api/health"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between rounded-md px-2.5 py-1.5 font-mono text-[11px] text-[#8B92A3] transition-colors hover:bg-[#161922] hover:text-[#F2F4F8]"
                >
                  <span>/api/health</span>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-[#232732] p-3">
          <div className="rounded-md border border-[#232732] bg-[#121419] p-3">
            <p className="truncate text-xs font-medium text-[#F2F4F8]">{data.user.name}</p>
            <p className="truncate font-mono text-[10px] text-[#70788B]">{data.user.email}</p>

            <div className="mt-3 space-y-1.5">
              {isDemo && (
                <button
                  type="button"
                  onClick={handleResetDemo}
                  disabled={resettingDemo}
                  className="flex w-full items-center justify-center gap-1.5 rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-300 transition-colors hover:bg-amber-500/20 disabled:opacity-60"
                >
                  <RotateCcw className={`h-3 w-3 ${resettingDemo ? "animate-spin" : ""}`} />
                  {resettingDemo ? "Resetting..." : "Reset Demo Fleet"}
                </button>
              )}
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-[#232732] bg-[#0B0C0F] px-2.5 py-1.5 text-[11px] font-medium text-[#8B92A3] transition-colors hover:border-[#343B4C] hover:text-[#F2F4F8]"
              >
                <LogOut className="h-3 w-3" />
                Sign Out
              </button>
            </div>
          </div>
          <p className="mt-2.5 px-1 text-[10px] text-[#565E70]">Built by Wojciech Kozłowski</p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#232732] bg-[#0B0C0F]/95 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="lg:hidden">
              <PingGridLogo compact />
            </Link>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-sm font-semibold text-[#F2F4F8] sm:text-base">
                  {data.user.status_title}
                </h1>
                {data.stats.down_count > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                    {data.stats.down_count} Down
                  </span>
                ) : data.stats.degraded_count > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                    Degraded
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    All Operational
                  </span>
                )}
              </div>
              <p className="hidden font-mono text-[11px] text-[#70788B] sm:block">
                Server-side HTTP probes · Neon PostgreSQL time-series · Scheduled worker /api/cron/check
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRunAllChecks}
              disabled={checkingAll || data.monitors.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#232732] bg-[#121419] px-3 py-1.5 text-xs font-medium text-[#E5E9F0] transition-colors hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingAll ? "animate-spin text-emerald-400" : ""}`} />
              {checkingAll ? "Probing Fleet..." : "Run All Checks"}
            </button>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-[#07140F] transition-colors hover:bg-emerald-400"
            >
              <Plus className="h-3.5 w-3.5" />
              New Monitor
            </button>
          </div>
        </header>

        {/* Mobile Tab Bar */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-[#232732] bg-[#0E1015] px-4 py-2 lg:hidden">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                activeTab === item.id
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "text-[#8B92A3]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Toast Banner */}
        {toast && (
          <div className="px-4 pt-3 sm:px-6">
            <div
              className={`flex items-center justify-between gap-3 rounded-md border px-3.5 py-2.5 text-xs ${
                toast.type === "ok"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                  : "border-rose-500/35 bg-rose-500/10 text-rose-200"
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="font-mono text-[10px] uppercase opacity-70 hover:opacity-100"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* KPI Strip */}
        <div className="grid grid-cols-2 divide-x divide-y divide-[#232732] border-b border-[#232732] bg-[#0E1015] sm:grid-cols-4 sm:divide-y-0">
          <div className="px-4 py-3.5 sm:px-6">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#70788B]">
              Fleet Health
            </p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#F2F4F8]">
              {data.stats.up_count + data.stats.degraded_count}
              <span className="text-sm font-normal text-[#70788B]">/{data.stats.total_monitors}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-[#8B92A3]">
              {data.stats.down_count > 0
                ? `${data.stats.down_count} down · ${data.stats.paused_count} paused`
                : `${data.stats.checks_last_24h} probes logged (24h)`}
            </p>
          </div>

          <div className="px-4 py-3.5 sm:px-6">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#70788B]">
              24h Fleet Uptime
            </p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-400">
              {data.stats.overall_uptime_24h !== null
                ? `${data.stats.overall_uptime_24h.toFixed(2)}%`
                : "—"}
            </p>
            <p className="mt-0.5 text-[11px] text-[#8B92A3]">Target SLA 99.50%</p>
          </div>

          <div className="px-4 py-3.5 sm:px-6">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#70788B]">
              Mean Response
            </p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#F2F4F8]">
              {data.stats.avg_latency_ms !== null ? `${data.stats.avg_latency_ms} ms` : "—"}
            </p>
            <p className="mt-0.5 text-[11px] text-[#8B92A3]">Across active endpoints</p>
          </div>

          <div className="px-4 py-3.5 sm:px-6">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#70788B]">
              Open Incidents
            </p>
            <p
              className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                data.stats.open_incidents > 0 ? "text-rose-400" : "text-[#F2F4F8]"
              }`}
            >
              {data.stats.open_incidents}
            </p>
            <p className="mt-0.5 text-[11px] text-[#8B92A3]">
              {data.incidents.length} total recorded
            </p>
          </div>
        </div>

        {/* Tab Body */}
        <main className="flex-1 p-4 sm:p-6">
          {/* TAB 1: MONITORS */}
          {activeTab === "monitors" && (
            <div className="space-y-6">
              {/* Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  {(["all", "up", "degraded", "down", "paused"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setStatusFilter(f)}
                      className={`rounded border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                        statusFilter === f
                          ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-300"
                          : "border-[#232732] bg-[#121419] text-[#8B92A3] hover:text-[#F2F4F8]"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter monitors by name or URL..."
                  className="w-full rounded-md border border-[#232732] bg-[#121419] px-3 py-1.5 text-xs text-[#F2F4F8] placeholder-[#5B6375] focus:border-emerald-500/50 focus:outline-none sm:w-64"
                />
              </div>

              {/* Monitor Ledger */}
              <div className="divide-y divide-[#232732] overflow-hidden rounded-lg border border-[#232732] bg-[#121419]">
                {filteredMonitors.length === 0 ? (
                  <div className="px-6 py-12 text-center">
                    <p className="text-sm font-medium text-[#C8CEDB]">
                      {data.monitors.length === 0
                        ? "No HTTP monitors configured yet."
                        : "No monitors match your current filter."}
                    </p>
                    <p className="mt-1 text-xs text-[#70788B]">
                      {data.monitors.length === 0
                        ? "Add an endpoint URL to start tracking live response times, uptime percentages, and incidents."
                        : "Clear the search box or switch the status filter back to All."}
                    </p>
                    {data.monitors.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setShowCreateModal(true)}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-[#07140F] hover:bg-emerald-400"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add First Monitor
                      </button>
                    )}
                  </div>
                ) : (
                  filteredMonitors.map((m) => {
                    const isSelected = selectedMonitor?.id === m.id;
                    const effStatus = !m.is_active ? "paused" : m.last_status;
                    const dotColor =
                      effStatus === "down"
                        ? "bg-rose-500"
                        : effStatus === "degraded"
                          ? "bg-amber-400"
                          : effStatus === "paused"
                            ? "bg-[#565E70]"
                            : "bg-emerald-400";

                    return (
                      <div
                        key={m.id}
                        onClick={() => setSelectedMonitorId(m.id)}
                        className={`cursor-pointer px-4 py-3.5 transition-colors sm:px-5 ${
                          isSelected ? "bg-[#171B24]" : "hover:bg-[#151820]"
                        }`}
                      >
                        <div className="grid grid-cols-1 items-center gap-3 lg:grid-cols-12">
                          {/* Endpoint Identity */}
                          <div className="min-w-0 lg:col-span-4">
                            <div className="flex items-center gap-2">
                              <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
                              <span className="truncate text-sm font-medium text-[#F2F4F8]">
                                {m.name}
                              </span>
                              <span className="shrink-0 rounded border border-[#232732] bg-[#0B0C0F] px-1.5 py-0.5 font-mono text-[10px] text-[#8B92A3]">
                                {m.method} {m.expected_status}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 pl-4">
                              <span className="truncate font-mono text-[11px] text-[#70788B]">
                                {m.url}
                              </span>
                            </div>
                          </div>

                          {/* 30-check Heartbeat Strip */}
                          <div
                            className="lg:col-span-4"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <HeartbeatStrip checks={m.recent_checks} slots={28} heightClass="h-5" />
                          </div>

                          {/* Metrics + Quick Actions */}
                          <div className="flex flex-wrap items-center justify-between gap-2.5 lg:col-span-4 lg:justify-end">
                            <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
                              <div className="text-right">
                                <span className="block text-[10px] uppercase text-[#666E80]">Uptime</span>
                                <span
                                  className={`font-semibold ${
                                    (m.uptime_24h ?? 100) < 99 ? "text-amber-300" : "text-emerald-400"
                                  }`}
                                >
                                  {m.uptime_24h !== null ? `${m.uptime_24h.toFixed(1)}%` : "—"}
                                </span>
                              </div>
                              <div className="text-right">
                                <span className="block text-[10px] uppercase text-[#666E80]">Last</span>
                                <span className="text-[#F2F4F8]">
                                  {m.last_latency_ms !== null ? `${m.last_latency_ms}ms` : "—"}
                                </span>
                              </div>
                              <div className="hidden text-right sm:block">
                                <span className="block text-[10px] uppercase text-[#666E80]">P95</span>
                                <span className="text-[#8B92A3]">
                                  {m.p95_latency_ms !== null ? `${m.p95_latency_ms}ms` : "—"}
                                </span>
                              </div>
                            </div>

                            <div
                              className="flex items-center gap-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => handleRunSingleCheck(m)}
                                disabled={checkingId === m.id}
                                title="Run live HTTP probe now"
                                className="inline-flex items-center gap-1 rounded border border-[#232732] bg-[#0B0C0F] px-2.5 py-1 font-mono text-[11px] text-[#C8CEDB] transition-colors hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-50"
                              >
                                <RefreshCw
                                  className={`h-3 w-3 ${checkingId === m.id ? "animate-spin text-emerald-400" : ""}`}
                                />
                                Ping
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingMonitor(m)}
                                title="Edit monitor"
                                className="rounded border border-[#232732] bg-[#0B0C0F] p-1.5 text-[#8B92A3] transition-colors hover:border-[#343B4C] hover:text-[#F2F4F8]"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleActive(m)}
                                title={m.is_active ? "Pause monitor" : "Resume monitor"}
                                className="rounded border border-[#232732] bg-[#0B0C0F] p-1.5 text-[#8B92A3] transition-colors hover:border-[#343B4C] hover:text-[#F2F4F8]"
                              >
                                {m.is_active ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Selected Monitor Telemetry Inspector */}
              {selectedMonitor && (
                <section className="rounded-lg border border-[#232732] bg-[#121419]">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232732] px-5 py-3.5">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-emerald-400">
                          Telemetry Inspector
                        </span>
                        <span className="text-[#2C3240]">·</span>
                        <span className="text-sm font-semibold text-[#F2F4F8]">
                          {selectedMonitor.name}
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-[#70788B]" suppressHydrationWarning>
                        {selectedMonitor.url} · Checked {formatRelativeTime(selectedMonitor.last_checked_at)} ·{" "}
                        {selectedMonitor.region_label}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleRunSingleCheck(selectedMonitor)}
                        disabled={checkingId === selectedMonitor.id}
                        className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-[#07140F] transition-colors hover:bg-emerald-400 disabled:opacity-60"
                      >
                        <Activity className="h-3.5 w-3.5" />
                        {checkingId === selectedMonitor.id ? "Probing..." : "Run Live Probe"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSimulateOutage(selectedMonitor)}
                        disabled={simulatingId === selectedMonitor.id}
                        title="Trigger a simulated 503 outage to test incident opening and HMAC webhook alerts"
                        className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 transition-colors hover:bg-amber-500/20 disabled:opacity-60"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        {simulatingId === selectedMonitor.id ? "Simulating..." : "Simulate Outage"}
                      </button>
                      <a
                        href={`/api/monitors/${selectedMonitor.id}/export`}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#232732] bg-[#0B0C0F] px-3 py-1.5 text-xs font-medium text-[#C8CEDB] transition-colors hover:border-[#343B4C] hover:text-[#F2F4F8]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        CSV
                      </a>
                      <button
                        type="button"
                        onClick={() => handleDeleteMonitor(selectedMonitor)}
                        aria-label={`Delete monitor ${selectedMonitor.name}`}
                        title={
                          confirmDeleteMonitorId === selectedMonitor.id
                            ? "Click again to confirm deletion"
                            : "Delete monitor"
                        }
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          confirmDeleteMonitorId === selectedMonitor.id
                            ? "border-rose-500 bg-rose-500 text-white"
                            : "border-rose-500/25 bg-rose-500/5 text-rose-300 hover:bg-rose-500/15"
                        }`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {confirmDeleteMonitorId === selectedMonitor.id && <span>Confirm Delete</span>}
                      </button>
                    </div>
                  </div>

                  {selectedMonitor.open_incident && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/25 bg-rose-500/10 px-5 py-2.5 text-xs text-rose-200">
                      <div className="flex items-center gap-2">
                        <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                        <span>
                          <strong>Active Incident:</strong> {selectedMonitor.open_incident.cause}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRunSingleCheck(selectedMonitor)}
                        className="rounded border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 font-mono text-[11px] font-semibold text-rose-100 hover:bg-rose-500/30"
                      >
                        Re-probe &amp; Auto-Resolve
                      </button>
                    </div>
                  )}

                  {/* Percentile Stats Bar */}
                  <div className="grid grid-cols-2 divide-x divide-y divide-[#232732] border-b border-[#232732] sm:grid-cols-5 sm:divide-y-0">
                    <div className="px-4 py-2.5">
                      <span className="block font-mono text-[10px] uppercase text-[#70788B]">24h Uptime</span>
                      <span className="font-mono text-sm font-semibold tabular-nums text-emerald-400">
                        {selectedMonitor.uptime_24h !== null ? `${selectedMonitor.uptime_24h.toFixed(2)}%` : "—"}
                      </span>
                    </div>
                    <div className="px-4 py-2.5">
                      <span className="block font-mono text-[10px] uppercase text-[#70788B]">P50 Median</span>
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#F2F4F8]">
                        {selectedMonitor.p50_latency_ms !== null ? `${selectedMonitor.p50_latency_ms} ms` : "—"}
                      </span>
                    </div>
                    <div className="px-4 py-2.5">
                      <span className="block font-mono text-[10px] uppercase text-[#70788B]">P95 Tail</span>
                      <span className="font-mono text-sm font-semibold tabular-nums text-amber-300">
                        {selectedMonitor.p95_latency_ms !== null ? `${selectedMonitor.p95_latency_ms} ms` : "—"}
                      </span>
                    </div>
                    <div className="px-4 py-2.5">
                      <span className="block font-mono text-[10px] uppercase text-[#70788B]">Average</span>
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#F2F4F8]">
                        {selectedMonitor.avg_latency_ms !== null ? `${selectedMonitor.avg_latency_ms} ms` : "—"}
                      </span>
                    </div>
                    <div className="px-4 py-2.5">
                      <span className="block font-mono text-[10px] uppercase text-[#70788B]">Samples</span>
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#C8CEDB]">
                        {selectedMonitor.total_checks}
                      </span>
                    </div>
                  </div>

                  {/* Chart + Recent Checks Grid */}
                  <div className="grid grid-cols-1 divide-y divide-[#232732] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                    <div className="p-5 lg:col-span-7">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8B92A3]">
                          Response Latency Time-Series (ms)
                        </p>
                        <div className="flex items-center gap-3 font-mono text-[10px]">
                          {selectedMonitor.p95_latency_ms !== null && (
                            <span className="inline-flex items-center gap-1.5 text-amber-300">
                              <span className="h-0.5 w-3 border-t border-dashed border-amber-400" />
                              P95 {selectedMonitor.p95_latency_ms}ms
                            </span>
                          )}
                          <span className="text-[#666E80]">
                            Degraded &ge; {selectedMonitor.degraded_threshold_ms}ms
                          </span>
                        </div>
                      </div>
                      <MonitorLatencyAreaChart
                        checks={selectedMonitor.recent_checks}
                        degradedThresholdMs={selectedMonitor.degraded_threshold_ms}
                        p95Ms={selectedMonitor.p95_latency_ms}
                      />
                    </div>

                    <div className="p-5 lg:col-span-5">
                      <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.12em] text-[#8B92A3]">
                        Latest Probe Log
                      </p>
                      <div className="max-h-56 overflow-y-auto rounded border border-[#232732] bg-[#0B0C0F]">
                        <table className="w-full text-left font-mono text-[11px]">
                          <thead className="sticky top-0 border-b border-[#232732] bg-[#0E1015] text-[10px] uppercase text-[#666E80]">
                            <tr>
                              <th className="px-3 py-2">Time (UTC)</th>
                              <th className="px-3 py-2">Code</th>
                              <th className="px-3 py-2 text-right">Latency</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#1A1E28] tabular-nums">
                            {[...selectedMonitor.recent_checks]
                              .reverse()
                              .slice(0, 12)
                              .map((chk) => (
                                <tr key={chk.id} className="hover:bg-[#121419]">
                                  <td className="px-3 py-1.5 text-[#8B92A3]" suppressHydrationWarning>
                                    {new Date(chk.checked_at).toISOString().slice(11, 19)}
                                  </td>
                                  <td className="px-3 py-1.5">
                                    <span
                                      className={
                                        !chk.is_up
                                          ? "text-rose-400"
                                          : chk.is_degraded
                                            ? "text-amber-300"
                                            : "text-emerald-400"
                                      }
                                    >
                                      {chk.status_code ?? "ERR"} {!chk.is_up ? "DOWN" : chk.is_degraded ? "SLOW" : "OK"}
                                    </span>
                                  </td>
                                  <td className="px-3 py-1.5 text-right text-[#F2F4F8]">
                                    {chk.latency_ms} ms
                                  </td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </section>
              )}
            </div>
          )}

          {/* TAB 2: LATENCY & SLA */}
          {activeTab === "analytics" && (
            <div className="space-y-6">
              <div className="rounded-lg border border-[#232732] bg-[#121419] p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-emerald-400">
                      01 / Fleet Percentile Benchmark
                    </p>
                    <h2 className="mt-0.5 text-sm font-semibold text-[#F2F4F8]">
                      P50 Median vs. P95 Tail Response Latency
                    </h2>
                  </div>
                  <div className="flex items-center gap-4 font-mono text-[11px] text-[#8B92A3]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" /> P50 Median
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-slate-500" /> P95 Tail
                    </span>
                  </div>
                </div>
                <FleetLatencyComparisonChart monitors={data.monitors} />
              </div>

              <div className="overflow-hidden rounded-lg border border-[#232732] bg-[#121419]">
                <div className="border-b border-[#232732] px-5 py-3.5">
                  <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8B92A3]">
                    02 / Service Level Agreement (SLA) Compliance Matrix
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#232732] bg-[#0E1015] font-mono text-[10px] uppercase tracking-wider text-[#70788B]">
                      <tr>
                        <th className="px-5 py-2.5">Endpoint</th>
                        <th className="px-4 py-2.5 text-right">24h Uptime</th>
                        <th className="px-4 py-2.5 text-right">P50</th>
                        <th className="px-4 py-2.5 text-right">P95</th>
                        <th className="px-4 py-2.5 text-right">Threshold</th>
                        <th className="px-5 py-2.5 text-right">SLA Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E222C] font-mono tabular-nums">
                      {data.monitors.map((m) => {
                        const meetsSla = (m.uptime_24h ?? 100) >= 99.5;
                        return (
                          <tr key={m.id} className="hover:bg-[#161922]">
                            <td className="px-5 py-3 font-sans">
                              <span className="font-medium text-[#F2F4F8]">{m.name}</span>
                              <span className="block font-mono text-[10px] text-[#70788B]">{m.url}</span>
                            </td>
                            <td className="px-4 py-3 text-right text-[#F2F4F8]">
                              {m.uptime_24h !== null ? `${m.uptime_24h.toFixed(2)}%` : "—"}
                            </td>
                            <td className="px-4 py-3 text-right text-[#C8CEDB]">
                              {m.p50_latency_ms !== null ? `${m.p50_latency_ms} ms` : "—"}
                            </td>
                            <td className="px-4 py-3 text-right text-amber-300">
                              {m.p95_latency_ms !== null ? `${m.p95_latency_ms} ms` : "—"}
                            </td>
                            <td className="px-4 py-3 text-right text-[#70788B]">
                              {m.degraded_threshold_ms} ms
                            </td>
                            <td className="px-5 py-3 text-right">
                              <span
                                className={`inline-flex rounded border px-2 py-0.5 text-[10px] uppercase ${
                                  meetsSla
                                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                    : "border-amber-500/35 bg-amber-500/10 text-amber-300"
                                }`}
                              >
                                {meetsSla ? "Within SLA" : "Breach"}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: INCIDENTS */}
          {activeTab === "incidents" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#F2F4F8]">Automated Incident Log</h2>
                  <p className="text-xs text-[#8B92A3]">
                    Incidents open automatically on probe failure and auto-resolve when the endpoint recovers.
                  </p>
                </div>
              </div>

              <div className="divide-y divide-[#232732] overflow-hidden rounded-lg border border-[#232732] bg-[#121419]">
                {data.incidents.length === 0 ? (
                  <div className="px-6 py-12 text-center">
                    <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-400" />
                    <p className="mt-2 text-sm font-medium text-[#F2F4F8]">Zero incidents recorded</p>
                    <p className="mt-1 text-xs text-[#70788B]">
                      Tip: Open any monitor and click &quot;Simulate Outage&quot; to test incident opening and webhook delivery.
                    </p>
                  </div>
                ) : (
                  data.incidents.map((inc) => {
                    const targetMonitor = data.monitors.find((m) => m.id === inc.monitor_id);
                    return (
                      <div key={inc.id} className="px-5 py-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                                inc.status === "open"
                                  ? "border-rose-500/35 bg-rose-500/10 text-rose-300"
                                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              }`}
                            >
                              {inc.status}
                            </span>
                            <h3 className="text-sm font-medium text-[#F2F4F8]">{inc.title}</h3>
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="font-mono text-xs tabular-nums text-[#8B92A3]">
                              Duration: {formatDuration(inc.duration_seconds)}
                            </span>
                            {inc.status === "open" && targetMonitor && (
                              <button
                                type="button"
                                onClick={() => handleRunSingleCheck(targetMonitor)}
                                disabled={checkingId === targetMonitor.id}
                                className="inline-flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] text-emerald-300 hover:bg-emerald-500/20"
                              >
                                <RefreshCw
                                  className={`h-3 w-3 ${checkingId === targetMonitor.id ? "animate-spin" : ""}`}
                                />
                                Re-check Now
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="mt-1.5 text-xs text-[#C8CEDB]">{inc.cause}</p>
                        <p className="mt-1.5 font-mono text-[10px] text-[#666E80]">
                          {inc.monitor_url} · Started {new Date(inc.started_at).toLocaleString()}
                          {inc.resolved_at
                            ? ` · Resolved ${new Date(inc.resolved_at).toLocaleString()}`
                            : " · Active"}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* TAB 4: WEBHOOKS & ALERTS */}
          {activeTab === "webhooks" && (
            <div className="space-y-6">
              {/* Add Webhook Form */}
              <form
                onSubmit={handleCreateWebhook}
                className="rounded-lg border border-[#232732] bg-[#121419] p-5"
              >
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-emerald-400">
                  01 / Add Alert Webhook
                </p>
                <p className="mt-1 text-xs text-[#8B92A3]">
                  Receive signed JSON HTTP POST payloads (<code className="font-mono text-[#C8CEDB]">X-PingGrid-Signature: sha256=...</code>) on outage and recovery events.
                </p>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-4">
                    <label htmlFor="wh-name" className="mb-1 block text-xs text-[#C8CEDB]">
                      Channel Name
                    </label>
                    <input
                      id="wh-name"
                      type="text"
                      required
                      value={whName}
                      onChange={(e) => setWhName(e.target.value)}
                      placeholder="Slack #ops-alerts"
                      className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-3 py-2 text-xs text-[#F2F4F8] placeholder-[#5B6375] focus:border-emerald-500/60 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-6">
                    <label htmlFor="wh-url" className="mb-1 block text-xs text-[#C8CEDB]">
                      Destination URL
                    </label>
                    <input
                      id="wh-url"
                      type="url"
                      required
                      value={whUrl}
                      onChange={(e) => setWhUrl(e.target.value)}
                      placeholder="https://httpbin.org/post"
                      className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-3 py-2 font-mono text-xs text-[#F2F4F8] placeholder-[#5B6375] focus:border-emerald-500/60 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-end sm:col-span-2">
                    <button
                      type="submit"
                      disabled={whCreating}
                      className="w-full rounded-md bg-emerald-500 px-3 py-2 text-xs font-semibold text-[#07140F] transition-colors hover:bg-emerald-400 disabled:opacity-60"
                    >
                      {whCreating ? "Adding..." : "Add Webhook"}
                    </button>
                  </div>
                </div>

                {newWebhookSecret && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs">
                    <div>
                      <span className="font-semibold text-emerald-300">Signing Secret (shown once): </span>
                      <code className="font-mono text-[#F2F4F8]">{newWebhookSecret.secret}</code>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyText("wh-secret", newWebhookSecret.secret)}
                        className="rounded border border-emerald-500/35 bg-[#0B0C0F] px-2.5 py-1 font-mono text-[11px] text-emerald-300"
                      >
                        {copiedKey === "wh-secret" ? "Copied" : "Copy Secret"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewWebhookSecret(null)}
                        aria-label="Dismiss signing secret"
                        className="rounded px-1.5 py-1 font-mono text-[10px] uppercase text-[#8B92A3] hover:text-[#F2F4F8]"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}
              </form>

              {/* Configured Webhooks */}
              <div className="divide-y divide-[#232732] overflow-hidden rounded-lg border border-[#232732] bg-[#121419]">
                <div className="bg-[#0E1015] px-5 py-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8B92A3]">
                    02 / Active Webhook Destinations ({data.webhooks.length})
                  </p>
                </div>
                {data.webhooks.length === 0 ? (
                  <div className="px-5 py-8 text-center text-xs text-[#70788B]">
                    No webhooks configured yet.
                  </div>
                ) : (
                  data.webhooks.map((wh) => (
                    <div
                      key={wh.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#F2F4F8]">{wh.name}</p>
                        <p className="truncate font-mono text-[11px] text-[#70788B]">{wh.url}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-[#666E80]">
                          Secret: {wh.secret_masked} · Events: {wh.events.join(", ")}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleTestWebhook(wh.id)}
                          disabled={testingWhId === wh.id}
                          className="inline-flex items-center gap-1.5 rounded border border-[#232732] bg-[#0B0C0F] px-3 py-1.5 text-xs font-medium text-[#C8CEDB] hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-50"
                        >
                          <Send className="h-3 w-3" />
                          {testingWhId === wh.id ? "Sending..." : "Send Test"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteWebhook(wh.id)}
                          aria-label={`Delete webhook ${wh.name}`}
                          title={
                            confirmDeleteWebhookId === wh.id
                              ? "Click again to confirm removal"
                              : "Delete webhook"
                          }
                          className={`inline-flex items-center gap-1 rounded border px-2 py-1.5 text-xs font-medium transition-colors ${
                            confirmDeleteWebhookId === wh.id
                              ? "border-rose-500 bg-rose-500 text-white"
                              : "border-rose-500/25 bg-rose-500/5 text-rose-300 hover:bg-rose-500/15"
                          }`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {confirmDeleteWebhookId === wh.id && <span>Confirm</span>}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Alert Delivery Log */}
              <div className="overflow-hidden rounded-lg border border-[#232732] bg-[#121419]">
                <div className="border-b border-[#232732] bg-[#0E1015] px-5 py-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8B92A3]">
                    03 / Webhook Delivery Log
                  </p>
                </div>
                {data.deliveries.length === 0 ? (
                  <div className="px-5 py-8 text-center text-xs text-[#70788B]">
                    No alert deliveries logged yet. Click &quot;Send Test&quot; above to inspect a live signed delivery.
                  </div>
                ) : (
                  <div className="divide-y divide-[#1E222C]">
                    {data.deliveries.map((d) => (
                      <div key={d.id} className="px-5 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] uppercase ${
                                d.success
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                  : "border-rose-500/35 bg-rose-500/10 text-rose-300"
                              }`}
                            >
                              {d.status_code ?? "ERR"}
                            </span>
                            <span className="text-[#F2F4F8]">{d.event_type}</span>
                            <span className="text-[#70788B]">→ {d.webhook_name}</span>
                          </div>
                          <span className="text-[11px] tabular-nums text-[#70788B]">
                            {d.response_ms}ms · {formatRelativeTime(d.delivered_at)}
                          </span>
                        </div>
                        <pre className="mt-2 overflow-x-auto rounded border border-[#1E222C] bg-[#0B0C0F] px-3 py-2 font-mono text-[10px] text-[#8B92A3]">
                          {d.payload_preview}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: PUBLIC STATUS PAGE */}
          {activeTab === "status" && (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <form
                onSubmit={handleSaveStatusSettings}
                className="space-y-4 rounded-lg border border-[#232732] bg-[#121419] p-5 xl:col-span-7"
              >
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-emerald-400">
                    Public Status Page Configuration
                  </p>
                  <p className="mt-1 text-xs text-[#8B92A3]">
                    Share a clean, read-only status page with customers or teammates — zero authentication required.
                  </p>
                </div>

                <div>
                  <label htmlFor="st-title" className="mb-1 block text-xs text-[#C8CEDB]">
                    Page Title
                  </label>
                  <input
                    id="st-title"
                    type="text"
                    required
                    value={statusTitle}
                    onChange={(e) => setStatusTitle(e.target.value)}
                    className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-3 py-2 text-sm text-[#F2F4F8] focus:border-emerald-500/60 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="st-desc" className="mb-1 block text-xs text-[#C8CEDB]">
                    Subtitle / Description
                  </label>
                  <textarea
                    id="st-desc"
                    rows={2}
                    value={statusDesc}
                    onChange={(e) => setStatusDesc(e.target.value)}
                    className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-3 py-2 text-xs text-[#F2F4F8] focus:border-emerald-500/60 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="st-slug" className="mb-1 block text-xs text-[#C8CEDB]">
                    Public URL Slug
                  </label>
                  <div className="flex items-center overflow-hidden rounded-md border border-[#232732] bg-[#0B0C0F]">
                    <span className="border-r border-[#232732] bg-[#141720] px-3 py-2 font-mono text-xs text-[#70788B]">
                      /status/
                    </span>
                    <input
                      id="st-slug"
                      type="text"
                      required
                      value={statusSlug}
                      onChange={(e) => setStatusSlug(e.target.value)}
                      className="flex-1 bg-transparent px-3 py-2 font-mono text-xs text-[#F2F4F8] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <button
                    type="submit"
                    disabled={savingStatus}
                    className="rounded-md bg-emerald-500 px-4 py-2 text-xs font-semibold text-[#07140F] transition-colors hover:bg-emerald-400 disabled:opacity-60"
                  >
                    {savingStatus ? "Saving..." : "Save Status Settings"}
                  </button>
                  <Link
                    href={`/status/${data.user.status_slug}`}
                    target="_blank"
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#232732] bg-[#0B0C0F] px-3.5 py-2 text-xs font-medium text-[#C8CEDB] hover:border-emerald-500/40 hover:text-emerald-300"
                  >
                    Open Live Status Page
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => copyText("tab-status", publicStatusUrl)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#232732] bg-[#0B0C0F] px-3.5 py-2 text-xs font-medium text-[#C8CEDB] hover:border-[#343B4C]"
                  >
                    {copiedKey === "tab-status" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey === "tab-status" ? "Copied" : "Copy Link"}
                  </button>
                </div>
              </form>

              <div className="rounded-lg border border-[#232732] bg-[#121419] p-5 xl:col-span-5">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8B92A3]">
                  Published Services Visibility
                </p>
                <p className="mt-1 text-xs text-[#70788B]">
                  Choose which monitors appear on <code className="font-mono text-[#C8CEDB]">/status/{data.user.status_slug}</code>.
                </p>
                <div className="mt-4 divide-y divide-[#1E222C] rounded border border-[#232732] bg-[#0B0C0F]">
                  {data.monitors.map((m) => (
                    <label
                      key={m.id}
                      className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-xs hover:bg-[#121419]"
                    >
                      <span className="truncate font-medium text-[#E5E9F0]">{m.name}</span>
                      <input
                        type="checkbox"
                        checked={m.is_public}
                        onChange={() => handleTogglePublic(m)}
                        className="h-3.5 w-3.5 rounded accent-emerald-500"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Create / Edit Monitor Modals */}
      {showCreateModal && (
        <MonitorModal
          mode="create"
          onClose={() => setShowCreateModal(false)}
          onSaved={async (savedName) => {
            await refreshDashboard();
            showToast("ok", `Monitor "${savedName}" created and live probe recorded.`);
          }}
        />
      )}

      {editingMonitor && (
        <MonitorModal
          mode="edit"
          initialMonitor={editingMonitor}
          onClose={() => setEditingMonitor(null)}
          onSaved={async (savedName) => {
            await refreshDashboard(editingMonitor.id);
            showToast("ok", `Updated "${savedName}".`);
          }}
        />
      )}
    </div>
  );
}
