"use client";

import { useState } from "react";
import type { CheckRecord } from "@/lib/types";

interface HeartbeatStripProps {
  checks: CheckRecord[];
  slots?: number;
  heightClass?: string;
}

export default function HeartbeatStrip({
  checks,
  slots = 32,
  heightClass = "h-6",
}: HeartbeatStripProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  // Pad from the left with empty slots so the newest check is always flush right
  const sliced = checks.slice(-slots);
  const padCount = Math.max(0, slots - sliced.length);
  const items: (CheckRecord | null)[] = [
    ...Array.from({ length: padCount }, () => null),
    ...sliced,
  ];

  const activeCheck = hoveredIdx !== null ? items[hoveredIdx] : null;

  return (
    <div className="relative" onMouseLeave={() => setHoveredIdx(null)}>
      <div className="flex items-center gap-[3px]" role="list" aria-label="Recent uptime heartbeat checks">
        {items.map((check, i) => {
          let barColor = "bg-[#1F232D]";
          if (check) {
            if (!check.is_up) barColor = "bg-rose-500 hover:bg-rose-400";
            else if (check.is_degraded) barColor = "bg-amber-400 hover:bg-amber-300";
            else barColor = "bg-emerald-500/85 hover:bg-emerald-400";
          }

          return (
            <div
              key={check ? check.id : `empty-${i}`}
              role="listitem"
              onMouseEnter={() => setHoveredIdx(check ? i : null)}
              className={`min-w-[3px] flex-1 rounded-[2px] transition-all duration-150 ${heightClass} ${barColor} ${
                hoveredIdx === i ? "scale-y-110 ring-1 ring-white/30" : ""
              }`}
            />
          );
        })}
      </div>

      {activeCheck && (
        <div className="pointer-events-none absolute -top-16 right-0 z-30 w-60 rounded-md border border-[#2C3240] bg-[#121419] px-3 py-2 text-[11px] shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`font-mono font-semibold uppercase tracking-wider ${
                !activeCheck.is_up
                  ? "text-rose-400"
                  : activeCheck.is_degraded
                    ? "text-amber-300"
                    : "text-emerald-400"
              }`}
            >
              {!activeCheck.is_up ? "Down" : activeCheck.is_degraded ? "Degraded" : "Operational"}
              {activeCheck.status_code ? ` · HTTP ${activeCheck.status_code}` : ""}
            </span>
            <span className="font-mono tabular-nums text-[#F2F4F8]">{activeCheck.latency_ms} ms</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-[#8B92A3]">
            <span className="font-mono tabular-nums">
              {new Date(activeCheck.checked_at).toLocaleString([], {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>
          {activeCheck.error_message && (
            <p className="mt-1 truncate text-[10px] text-rose-300">{activeCheck.error_message}</p>
          )}
        </div>
      )}
    </div>
  );
}
