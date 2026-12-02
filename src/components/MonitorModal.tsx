"use client";

import { useState } from "react";
import { X, Radio } from "lucide-react";
import type { MonitorMethod, MonitorSummary } from "@/lib/types";

interface MonitorModalProps {
  mode: "create" | "edit";
  initialMonitor?: MonitorSummary | null;
  onClose: () => void;
  onSaved: (savedName: string) => Promise<void> | void;
}

const PRESETS = [
  { name: "LinkPulse API", url: "https://lnkp.vercel.app/api/health", keyword: "ok" },
  { name: "RoleFlow API", url: "https://roleflow-two.vercel.app/api/health", keyword: "ok" },
  { name: "SplitLedger API", url: "https://spledger.vercel.app/api/health", keyword: "ok" },
  { name: "GitHub Zen API", url: "https://api.github.com/zen", keyword: "" },
];

export default function MonitorModal({
  mode,
  initialMonitor,
  onClose,
  onSaved,
}: MonitorModalProps) {
  const [name, setName] = useState(initialMonitor?.name ?? "");
  const [url, setUrl] = useState(initialMonitor?.url ?? "");
  const [method, setMethod] = useState<MonitorMethod>(initialMonitor?.method ?? "GET");
  const [expectedStatus, setExpectedStatus] = useState(String(initialMonitor?.expected_status ?? 200));
  const [timeoutMs, setTimeoutMs] = useState(String(initialMonitor?.timeout_ms ?? 8000));
  const [degradedMs, setDegradedMs] = useState(String(initialMonitor?.degraded_threshold_ms ?? 1200));
  const [intervalSec, setIntervalSec] = useState(String(initialMonitor?.interval_seconds ?? 300));
  const [keywordMatch, setKeywordMatch] = useState(initialMonitor?.keyword_match ?? "");
  const [isPublic, setIsPublic] = useState(initialMonitor?.is_public ?? true);
  const [runImmediately, setRunImmediately] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const payload = {
        name: name.trim(),
        url: url.trim(),
        method,
        expected_status: Number(expectedStatus) || 200,
        timeout_ms: Number(timeoutMs) || 8000,
        degraded_threshold_ms: Number(degradedMs) || 1200,
        interval_seconds: Number(intervalSec) || 300,
        keyword_match: keywordMatch.trim() || null,
        is_public: isPublic,
        ...(mode === "create" ? { run_immediately: runImmediately } : {}),
      };

      const endpoint =
        mode === "edit" && initialMonitor ? `/api/monitors/${initialMonitor.id}` : "/api/monitors";
      const res = await fetch(endpoint, {
        method: mode === "edit" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save monitor");
        return;
      }

      await onSaved(name.trim());
      onClose();
    } catch {
      setError("Network error while saving monitor");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="monitor-modal-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-[#232732] bg-[#121419] shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-[#232732] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-emerald-400" />
            <h2 id="monitor-modal-title" className="text-sm font-semibold text-[#F2F4F8]">
              {mode === "edit" ? "Edit Monitor" : "Add HTTP Endpoint Monitor"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-[#8B92A3] transition-colors hover:bg-[#1A1E27] hover:text-[#F2F4F8]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {error && (
              <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            {mode === "create" && (
              <div>
                <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B92A3]">
                  Quick Fill Targets
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map((p) => (
                    <button
                      key={p.url}
                      type="button"
                      onClick={() => {
                        setName(p.name);
                        setUrl(p.url);
                        setKeywordMatch(p.keyword);
                        setMethod("GET");
                        setExpectedStatus("200");
                      }}
                      className="rounded border border-[#232732] bg-[#0B0C0F] px-2.5 py-1 text-[11px] font-medium text-[#C8CEDB] transition-colors hover:border-emerald-500/40 hover:text-emerald-300"
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label htmlFor="mon-name" className="mb-1 block text-xs font-medium text-[#C8CEDB]">
                Monitor Name
              </label>
              <input
                id="mon-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Production Billing API"
                className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-3 py-2 text-sm text-[#F2F4F8] placeholder-[#5B6375] focus:border-emerald-500/60 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="mon-url" className="mb-1 block text-xs font-medium text-[#C8CEDB]">
                Target Endpoint URL
              </label>
              <input
                id="mon-url"
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://api.example.com/health"
                className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-3 py-2 font-mono text-xs text-[#F2F4F8] placeholder-[#5B6375] focus:border-emerald-500/60 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-[#70788B]">
                Protected by server-side SSRF validation (public HTTP/HTTPS targets only).
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mon-method" className="mb-1 block text-xs font-medium text-[#C8CEDB]">
                  HTTP Method
                </label>
                <select
                  id="mon-method"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as MonitorMethod)}
                  className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-3 py-2 font-mono text-xs text-[#F2F4F8] focus:border-emerald-500/60 focus:outline-none"
                >
                  <option value="GET">GET</option>
                  <option value="HEAD">HEAD</option>
                </select>
              </div>
              <div>
                <label htmlFor="mon-status" className="mb-1 block text-xs font-medium text-[#C8CEDB]">
                  Expected Status
                </label>
                <input
                  id="mon-status"
                  type="number"
                  min={100}
                  max={599}
                  value={expectedStatus}
                  onChange={(e) => setExpectedStatus(e.target.value)}
                  className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-3 py-2 font-mono text-xs tabular-nums text-[#F2F4F8] focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="mon-timeout" className="mb-1 block text-xs font-medium text-[#C8CEDB]">
                  Timeout (ms)
                </label>
                <input
                  id="mon-timeout"
                  type="number"
                  min={1000}
                  max={15000}
                  step={500}
                  value={timeoutMs}
                  onChange={(e) => setTimeoutMs(e.target.value)}
                  className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-2.5 py-2 font-mono text-xs tabular-nums text-[#F2F4F8] focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="mon-degraded" className="mb-1 block text-xs font-medium text-[#C8CEDB]">
                  Degraded (&ge; ms)
                </label>
                <input
                  id="mon-degraded"
                  type="number"
                  min={100}
                  max={15000}
                  step={100}
                  value={degradedMs}
                  onChange={(e) => setDegradedMs(e.target.value)}
                  className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-2.5 py-2 font-mono text-xs tabular-nums text-[#F2F4F8] focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="mon-interval" className="mb-1 block text-xs font-medium text-[#C8CEDB]">
                  Interval
                </label>
                <select
                  id="mon-interval"
                  value={intervalSec}
                  onChange={(e) => setIntervalSec(e.target.value)}
                  className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-2.5 py-2 font-mono text-xs text-[#F2F4F8] focus:border-emerald-500/60 focus:outline-none"
                >
                  <option value="60">1 min</option>
                  <option value="300">5 min</option>
                  <option value="900">15 min</option>
                  <option value="3600">1 hr</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="mon-keyword" className="mb-1 block text-xs font-medium text-[#C8CEDB]">
                Body Keyword Assertion <span className="font-normal text-[#70788B]">(optional, GET only)</span>
              </label>
              <input
                id="mon-keyword"
                type="text"
                disabled={method === "HEAD"}
                value={keywordMatch}
                onChange={(e) => setKeywordMatch(e.target.value)}
                placeholder='e.g., "status":"ok" or ok'
                className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-3 py-2 font-mono text-xs text-[#F2F4F8] placeholder-[#5B6375] focus:border-emerald-500/60 focus:outline-none disabled:opacity-45"
              />
            </div>

            <div className="space-y-2 border-t border-[#232732] pt-3">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[#C8CEDB]">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[#2C3240] bg-[#0B0C0F] accent-emerald-500"
                />
                Show on public shareable status page
              </label>

              {mode === "create" && (
                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[#C8CEDB]">
                  <input
                    type="checkbox"
                    checked={runImmediately}
                    onChange={(e) => setRunImmediately(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-[#2C3240] bg-[#0B0C0F] accent-emerald-500"
                  />
                  Execute live HTTP probe immediately on creation
                </label>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-[#232732] bg-[#0E1015] px-5 py-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#232732] bg-[#121419] px-3.5 py-1.5 text-xs font-medium text-[#C8CEDB] transition-colors hover:border-[#343B4C] hover:text-[#F2F4F8]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-[#07140F] transition-colors hover:bg-emerald-400 disabled:opacity-60"
            >
              {saving
                ? mode === "create" && runImmediately
                  ? "Probing & Saving..."
                  : "Saving..."
                : mode === "edit"
                  ? "Save Changes"
                  : "Create Monitor"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
