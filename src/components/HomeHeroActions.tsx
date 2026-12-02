"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Play, Radio } from "lucide-react";

interface HeroUser {
  id: string;
  email: string;
  name: string;
}

export default function HomeHeroActions({ initialUser }: { initialUser: HeroUser | null }) {
  const router = useRouter();
  const [user, setUser] = useState<HeroUser | null>(initialUser);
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

  async function handleTryDemo() {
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

  return (
    <div className="mt-8 flex flex-wrap items-center gap-3">
      {user ? (
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-md bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-[#07140F] transition-colors hover:bg-emerald-400"
        >
          <Radio className="h-4 w-4" />
          Open Operations Console
          <ArrowRight className="h-4 w-4" />
        </Link>
      ) : (
        <>
          <button
            type="button"
            onClick={handleTryDemo}
            disabled={busyDemo}
            className="inline-flex items-center gap-2 rounded-md bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-[#07140F] transition-colors hover:bg-emerald-400 disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {busyDemo ? "Opening Demo Console..." : "Try Live Demo Workspace"}
          </button>
          <Link
            href="/login?mode=register"
            className="inline-flex items-center gap-2 rounded-md border border-[#232732] bg-[#121419] px-5 py-2.5 text-sm font-medium text-[#E5E9F0] transition-colors hover:border-[#3A4154] hover:bg-[#171A22]"
          >
            Create Free Account
          </Link>
        </>
      )}

      <Link
        href="/status/portfolio-stack-demo"
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono text-[#8B92A3] transition-colors hover:text-emerald-400"
      >
        View Public Status Page
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}
