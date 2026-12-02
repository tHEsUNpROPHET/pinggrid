# PingGrid — Uptime & API Health Monitor

Full-stack HTTP endpoint monitoring, latency percentile telemetry (P50 / P95), automated incident tracking, HMAC-SHA256 webhook alerting, and shareable public status pages built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Recharts**, and **Neon Serverless PostgreSQL** on **Vercel**.

Built by **Wojciech Kozłowski** using AI-assisted development (Google Antigravity).

## Key Engineering Features
- **SSRF-Guarded Live HTTP Probe Engine:** Server-side `GET` and `HEAD` probes using `AbortController` timeouts, expected HTTP status verification, optional response-body keyword assertions, and strict SSRF protection blocking loopback, RFC-1918 private networks, link-local ranges, and cloud metadata endpoints.
- **Time-Series Latency & SLA Telemetry:** Calculates 24h/7d uptime percentages and `P50` / `P95` / mean response latencies from PostgreSQL check history, visualized with interactive 32-bar heartbeat strips and Recharts area/bar charts.
- **Automated Incident State Machine:** Automatically opens incidents on probe failure with diagnostic root causes and auto-resolves them on recovery with computed outage duration — plus a one-click **Simulate Outage** drill to test alerting end-to-end.
- **Signed HMAC-SHA256 Alert Webhooks:** Dispatches `monitor.down`, `monitor.recovered`, and `webhook.test` JSON payloads signed with `X-PingGrid-Signature: sha256=...` and persists full delivery logs (`status_code`, response time, payload preview).
- **Scheduled Cron Worker & Public Status Pages:** Includes a `vercel.json` scheduled worker (`/api/cron/check` protected by `CRON_SECRET`), RFC-4180 CSV check-history export, `bcrypt` + `HttpOnly` JWT authentication, a one-click resettable **Demo Operations Workspace**, and customizable no-login public status pages (`/status/[slug]`).

## Tech Stack
- **Framework:** Next.js 16 (App Router) + React 19 + TypeScript
- **Styling:** Tailwind CSS v4 (Obsidian Pro industrial telemetry design)
- **Charts:** Recharts
- **Database:** Neon Serverless PostgreSQL (`@neondatabase/serverless`)
- **Validation & Security:** Zod, `bcryptjs`, `jose` (HS256 JWT), SSRF IP/hostname guard, HMAC-SHA256 webhook signatures, in-memory sliding-window rate limiter

## Environment Variables
- `DATABASE_URL` — Neon Serverless PostgreSQL connection string
- `JWT_SECRET` — Secret key for signing `HttpOnly` session tokens (required in production)
- `CRON_SECRET` — Bearer token protecting `/api/cron/check` (required in production; requests are rejected without it)

## Local Development
```bash
npm install
npm run dev
```
