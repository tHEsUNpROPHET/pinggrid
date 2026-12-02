"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ArrowLeft, Play } from "lucide-react";
import { PingGridLogo } from "@/components/Navbar";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialMode = searchParams.get("mode") === "register" ? "register" : "login";

  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "register"
          ? { name: name.trim(), email: email.trim(), password }
          : { email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        return;
      }

      window.dispatchEvent(new Event("pg-auth-changed"));
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error while connecting to server");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemo() {
    setError(null);
    setDemoBusy(true);
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      if (!res.ok) {
        setError("Could not launch demo workspace");
        return;
      }
      window.dispatchEvent(new Event("pg-auth-changed"));
      router.push("/dashboard");
      router.refresh();
    } finally {
      setDemoBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0B0C0F] px-4 py-12 text-[#F2F4F8]">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <Link href="/">
            <PingGridLogo />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1 font-mono text-xs text-[#8B92A3] hover:text-[#F2F4F8]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Overview
          </Link>
        </div>

        <div className="rounded-lg border border-[#232732] bg-[#121419] p-6">
          <div className="grid grid-cols-2 rounded-md border border-[#232732] bg-[#0B0C0F] p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`rounded py-1.5 text-xs font-semibold transition-colors ${
                mode === "login"
                  ? "bg-[#1A1F2B] text-[#F2F4F8]"
                  : "text-[#8B92A3] hover:text-[#F2F4F8]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`rounded py-1.5 text-xs font-semibold transition-colors ${
                mode === "register"
                  ? "bg-[#1A1F2B] text-[#F2F4F8]"
                  : "text-[#8B92A3] hover:text-[#F2F4F8]"
              }`}
            >
              Create Account
            </button>
          </div>

          <h1 className="mt-5 text-lg font-semibold text-[#F2F4F8]">
            {mode === "register" ? "Create your monitoring workspace" : "Sign in to PingGrid"}
          </h1>
          <p className="mt-1 text-xs text-[#8B92A3]">
            {mode === "register"
              ? "Monitor HTTP endpoints, track P50/P95 latencies, and publish a live status page."
              : "Access your monitors, incident timelines, and webhook alert logs."}
          </p>

          {error && (
            <div className="mt-4 rounded-md border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            {mode === "register" && (
              <div>
                <label htmlFor="auth-name" className="mb-1 block text-xs font-medium text-[#C8CEDB]">
                  Workspace or Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Acme Platform Ops"
                  className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-3 py-2 text-sm text-[#F2F4F8] placeholder-[#5B6375] focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-[#C8CEDB]">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-3 py-2 text-sm text-[#F2F4F8] placeholder-[#5B6375] focus:border-emerald-500/60 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="mb-1 block text-xs font-medium text-[#C8CEDB]">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-md border border-[#232732] bg-[#0B0C0F] px-3 py-2 text-sm text-[#F2F4F8] placeholder-[#5B6375] focus:border-emerald-500/60 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 w-full rounded-md bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-[#07140F] transition-colors hover:bg-emerald-400 disabled:opacity-60"
            >
              {submitting
                ? "Please wait..."
                : mode === "register"
                  ? "Create Free Account"
                  : "Sign In"}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#232732]" />
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#666E80]">or</span>
            <div className="h-px flex-1 bg-[#232732]" />
          </div>

          <button
            type="button"
            onClick={handleDemo}
            disabled={demoBusy}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/18 disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {demoBusy ? "Launching Demo..." : "Enter Demo Operations Workspace"}
          </button>
        </div>

        <p className="mt-6 text-center text-[11px] text-[#565E70]">
          PingGrid · Built by Wojciech Kozłowski
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0B0C0F] font-mono text-xs text-[#8B92A3]">
          Loading authentication...
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
