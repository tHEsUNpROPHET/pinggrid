"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Activity, ArrowUpRight, LogOut } from "lucide-react";

interface NavUser {
  id: string;
  email: string;
  name: string;
  status_slug?: string;
}

export function PingGridLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="relative flex h-7 w-7 items-center justify-center rounded-md border border-[#232732] bg-[#121419]">
        <svg viewBox="0 0 24 24" className="h-4 w-4 text-emerald-400" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 12h4l2.5-6 4 12 2.5-6H21" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#0B0C0F]" />
      </span>
      {!compact && (
        <span className="font-semibold tracking-tight text-[#F2F4F8]">
          Ping<span className="text-emerald-400">Grid</span>
        </span>
      )}
    </span>
  );
}

export default function Navbar({ initialUser }: { initialUser: NavUser | null }) {
  const router = useRouter();
  const [user, setUser] = useState<NavUser | null>(initialUser);
  const [busyDemo, setBusyDemo] = useState(false);

  useEffect(() => {
    let active = true;
    const syncAuth = () => {
      fetch("/api/auth/me", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => {
          if (active) setUser(d.user ?? null);
        })
        .catch(() => {});
    };

    syncAuth();
    window.addEventListener("pageshow", syncAuth);
    window.addEventListener("pg-auth-changed", syncAuth);
    return () => {
      active = false;
      window.removeEventListener("pageshow", syncAuth);
      window.removeEventListener("pg-auth-changed", syncAuth);
    };
  }, []);

  async function handleDemo() {
    setBusyDemo(true);
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      if (res.ok) {
        window.dispatchEvent(new Event("pg-auth-changed"));
        router.push("/dashboard");
        router.refresh();
      }
    } finally {
      setBusyDemo(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    window.dispatchEvent(new Event("pg-auth-changed"));
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[#232732] bg-[#0B0C0F]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="focus:outline-none">
            <PingGridLogo />
          </Link>
          <nav className="hidden items-center gap-5 text-xs font-medium text-[#8B92A3] sm:flex">
            <Link
              href="/status/portfolio-stack-demo"
              className="inline-flex items-center gap-1 transition-colors hover:text-[#F2F4F8]"
            >
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
              Public Status Demo
            </Link>
            <a
              href="/api/health"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono transition-colors hover:text-[#F2F4F8]"
            >
              /api/health
              <ArrowUpRight className="h-3 w-3 opacity-60" />
            </a>
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          {user ? (
            <>
              <Link
                href="/dashboard"
                className="rounded-md bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-[#07140F] transition-colors hover:bg-emerald-400"
              >
                Open Console
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#232732] bg-[#121419] px-3 py-1.5 text-xs font-medium text-[#8B92A3] transition-colors hover:border-[#343B4C] hover:text-[#F2F4F8]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-md border border-[#232732] bg-[#121419] px-3 py-1.5 text-xs font-medium text-[#C8CEDB] transition-colors hover:border-[#343B4C] hover:text-[#F2F4F8]"
              >
                Sign In
              </Link>
              <button
                type="button"
                onClick={handleDemo}
                disabled={busyDemo}
                className="rounded-md bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-[#07140F] transition-colors hover:bg-emerald-400 disabled:opacity-60"
              >
                {busyDemo ? "Loading..." : "Try Demo"}
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
