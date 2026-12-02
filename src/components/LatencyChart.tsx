"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CheckRecord, MonitorSummary } from "@/lib/types";

export function MonitorLatencyAreaChart({
  checks,
  degradedThresholdMs,
  p95Ms,
}: {
  checks: CheckRecord[];
  degradedThresholdMs: number;
  p95Ms: number | null;
}) {
  if (checks.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center rounded-md border border-dashed border-[#232732] text-xs text-[#8B92A3]">
        No probe samples recorded yet. Click Run Check Now to capture latency telemetry.
      </div>
    );
  }

  const data = checks.map((c) => ({
    time: new Date(c.checked_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    fullTime: new Date(c.checked_at).toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
    latency: c.latency_ms,
    status: !c.is_up ? "DOWN" : c.is_degraded ? "DEGRADED" : "UP",
    code: c.status_code ?? "ERR",
  }));

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="pgLatencyFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#1E222C" vertical={false} />
          <XAxis
            dataKey="time"
            tick={{ fill: "#70788B", fontSize: 10, fontFamily: "var(--font-geist-mono)" }}
            axisLine={{ stroke: "#232732" }}
            tickLine={false}
            minTickGap={28}
          />
          <YAxis
            tick={{ fill: "#70788B", fontSize: 10, fontFamily: "var(--font-geist-mono)" }}
            axisLine={false}
            tickLine={false}
            unit="ms"
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#121419",
              border: "1px solid #2C3240",
              borderRadius: "6px",
              fontSize: "11px",
              fontFamily: "var(--font-geist-mono)",
              color: "#F2F4F8",
            }}
            labelStyle={{ color: "#8B92A3", marginBottom: "4px" }}
            formatter={(val, _name, props) => {
              const p = props.payload as { status: string; code: string | number };
              return [`${val} ms (${p.status} · ${p.code})`, "Response"];
            }}
            labelFormatter={(_label, payload) => {
              const first = payload?.[0]?.payload as { fullTime?: string } | undefined;
              return first?.fullTime ?? "";
            }}
          />
          {p95Ms !== null && (
            <ReferenceLine
              y={p95Ms}
              stroke="#F59E0B"
              strokeDasharray="4 4"
              strokeOpacity={0.65}
              label={{
                value: `P95 ${p95Ms}ms`,
                position: "insideTopRight",
                fill: "#F59E0B",
                fontSize: 10,
                fontFamily: "var(--font-geist-mono)",
              }}
            />
          )}
          {degradedThresholdMs > 0 && degradedThresholdMs < 5000 && (
            <ReferenceLine
              y={degradedThresholdMs}
              stroke="#EF4444"
              strokeDasharray="2 4"
              strokeOpacity={0.35}
            />
          )}
          <Area
            type="monotone"
            dataKey="latency"
            stroke="#10B981"
            strokeWidth={1.75}
            fill="url(#pgLatencyFill)"
            dot={false}
            activeDot={{ r: 4, fill: "#10B981", stroke: "#0B0C0F", strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function FleetLatencyComparisonChart({ monitors }: { monitors: MonitorSummary[] }) {
  const data = monitors.map((m) => ({
    name: m.name.length > 18 ? `${m.name.slice(0, 17)}…` : m.name,
    fullName: m.name,
    p50: m.p50_latency_ms ?? 0,
    p95: m.p95_latency_ms ?? 0,
    uptime: m.uptime_24h ?? 0,
  }));

  if (data.length === 0) {
    return (
      <div className="flex h-60 items-center justify-center rounded-md border border-dashed border-[#232732] text-xs text-[#8B92A3]">
        Add monitors to compare P50 and P95 response latencies.
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }} barGap={4}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1E222C" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fill: "#8B92A3", fontSize: 10, fontFamily: "var(--font-geist-mono)" }}
            axisLine={{ stroke: "#232732" }}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: "#70788B", fontSize: 10, fontFamily: "var(--font-geist-mono)" }}
            axisLine={false}
            tickLine={false}
            unit="ms"
          />
          <Tooltip
            cursor={{ fill: "#181B22" }}
            contentStyle={{
              backgroundColor: "#121419",
              border: "1px solid #2C3240",
              borderRadius: "6px",
              fontSize: "11px",
              fontFamily: "var(--font-geist-mono)",
              color: "#F2F4F8",
            }}
            labelFormatter={(_l, payload) => {
              const first = payload?.[0]?.payload as { fullName?: string } | undefined;
              return first?.fullName ?? "";
            }}
          />
          <Bar dataKey="p50" name="P50 Median (ms)" fill="#10B981" radius={[3, 3, 0, 0]} maxBarSize={26} />
          <Bar dataKey="p95" name="P95 Tail (ms)" fill="#475569" radius={[3, 3, 0, 0]} maxBarSize={26} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
