import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { generateId, toIsoString } from "./utils";
import type { UserProfile } from "./types";

let cachedSql: NeonQueryFunction<false, false> | null = null;
let schemaPromise: Promise<void> | null = null;

export function getDb(): NeonQueryFunction<false, false> {
  if (cachedSql) return cachedSql;
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connectionString) {
    throw new Error(
      "Missing DATABASE_URL (or POSTGRES_URL) environment variable. Connect Neon Postgres in Vercel Storage or add it to .env.local."
    );
  }
  cachedSql = neon(connectionString);
  return cachedSql;
}

export async function ensureSchema(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const sql = getDb();

      await sql`
        CREATE TABLE IF NOT EXISTS pg_users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          status_slug TEXT UNIQUE NOT NULL,
          status_title TEXT NOT NULL DEFAULT 'System Status',
          status_description TEXT NOT NULL DEFAULT 'Live uptime, response latency, and incident history.',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS pg_monitors (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES pg_users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          url TEXT NOT NULL,
          method TEXT NOT NULL DEFAULT 'GET',
          expected_status INTEGER NOT NULL DEFAULT 200,
          timeout_ms INTEGER NOT NULL DEFAULT 8000,
          degraded_threshold_ms INTEGER NOT NULL DEFAULT 1200,
          interval_seconds INTEGER NOT NULL DEFAULT 300,
          keyword_match TEXT,
          region_label TEXT NOT NULL DEFAULT 'fra1 · Europe',
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          is_public BOOLEAN NOT NULL DEFAULT TRUE,
          last_status TEXT NOT NULL DEFAULT 'pending',
          last_status_code INTEGER,
          last_latency_ms INTEGER,
          last_error TEXT,
          last_checked_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS pg_checks (
          id TEXT PRIMARY KEY,
          monitor_id TEXT NOT NULL REFERENCES pg_monitors(id) ON DELETE CASCADE,
          status_code INTEGER,
          latency_ms INTEGER NOT NULL,
          is_up BOOLEAN NOT NULL,
          is_degraded BOOLEAN NOT NULL DEFAULT FALSE,
          error_message TEXT,
          checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS pg_incidents (
          id TEXT PRIMARY KEY,
          monitor_id TEXT NOT NULL REFERENCES pg_monitors(id) ON DELETE CASCADE,
          status TEXT NOT NULL DEFAULT 'open',
          title TEXT NOT NULL,
          cause TEXT NOT NULL,
          started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          resolved_at TIMESTAMPTZ,
          duration_seconds INTEGER
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS pg_webhooks (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES pg_users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          url TEXT NOT NULL,
          secret TEXT NOT NULL,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          events TEXT NOT NULL DEFAULT 'monitor.down,monitor.recovered',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS pg_alert_deliveries (
          id TEXT PRIMARY KEY,
          webhook_id TEXT NOT NULL REFERENCES pg_webhooks(id) ON DELETE CASCADE,
          incident_id TEXT REFERENCES pg_incidents(id) ON DELETE SET NULL,
          monitor_id TEXT REFERENCES pg_monitors(id) ON DELETE SET NULL,
          event_type TEXT NOT NULL,
          status_code INTEGER,
          success BOOLEAN NOT NULL,
          response_ms INTEGER NOT NULL DEFAULT 0,
          payload_preview TEXT NOT NULL,
          delivered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`CREATE INDEX IF NOT EXISTS idx_pg_monitors_user ON pg_monitors(user_id, created_at ASC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_pg_checks_monitor_time ON pg_checks(monitor_id, checked_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_pg_incidents_monitor_time ON pg_incidents(monitor_id, started_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_pg_webhooks_user ON pg_webhooks(user_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_pg_deliveries_webhook ON pg_alert_deliveries(webhook_id, delivered_at DESC)`;
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }

  return schemaPromise;
}

export const DEMO_EMAIL = "demo@pinggrid.dev";
export const DEMO_STATUS_SLUG = "portfolio-stack-demo";

function mapUserRow(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    status_slug: String(row.status_slug),
    status_title: String(row.status_title),
    status_description: String(row.status_description),
    created_at: toIsoString(row.created_at),
  };
}

export async function getUserById(userId: string): Promise<UserProfile | null> {
  await ensureSchema();
  const sql = getDb();
  const rows = (await sql`
    SELECT id, email, name, status_slug, status_title, status_description, created_at
    FROM pg_users
    WHERE id = ${userId}
    LIMIT 1
  `) as Record<string, unknown>[];
  return rows.length > 0 ? mapUserRow(rows[0]) : null;
}

async function findOrCreateDemoUser(): Promise<UserProfile> {
  await ensureSchema();
  const sql = getDb();

  const existing = (await sql`
    SELECT id, email, name, status_slug, status_title, status_description, created_at
    FROM pg_users
    WHERE email = ${DEMO_EMAIL}
    LIMIT 1
  `) as Record<string, unknown>[];

  if (existing.length > 0) return mapUserRow(existing[0]);

  const id = generateId("usr");
  const passwordHash = await bcrypt.hash("demo-pinggrid-2026", 10);

  const inserted = (await sql`
    INSERT INTO pg_users (id, email, name, password_hash, status_slug, status_title, status_description)
    VALUES (
      ${id},
      ${DEMO_EMAIL},
      ${"Demo Operations"},
      ${passwordHash},
      ${DEMO_STATUS_SLUG},
      ${"Production Portfolio Stack"},
      ${"Live HTTP health probes, response latency percentiles, and automated incident logs for deployed full-stack services."}
    )
    ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
    RETURNING id, email, name, status_slug, status_title, status_description, created_at
  `) as Record<string, unknown>[];

  return mapUserRow(inserted[0]);
}

export async function ensureDemoUserWithSeedData(): Promise<UserProfile> {
  const user = await findOrCreateDemoUser();
  const sql = getDb();

  const countRows = (await sql`
    SELECT COUNT(*)::int AS total FROM pg_monitors WHERE user_id = ${user.id}
  `) as { total: number }[];

  if ((countRows[0]?.total ?? 0) === 0) {
    await seedDemoMonitors(user.id);
  }

  return user;
}

export async function resetDemoUserData(): Promise<UserProfile> {
  const user = await findOrCreateDemoUser();
  const sql = getDb();

  await sql`DELETE FROM pg_monitors WHERE user_id = ${user.id}`;
  await sql`DELETE FROM pg_webhooks WHERE user_id = ${user.id}`;
  await sql`
    UPDATE pg_users
    SET
      status_slug = ${DEMO_STATUS_SLUG},
      status_title = ${"Production Portfolio Stack"},
      status_description = ${"Live HTTP health probes, response latency percentiles, and automated incident logs for deployed full-stack services."}
    WHERE id = ${user.id}
  `;

  await seedDemoMonitors(user.id);
  return (await getUserById(user.id)) ?? user;
}

interface SeedMonitorSpec {
  name: string;
  url: string;
  method: "GET" | "HEAD";
  expectedStatus: number;
  degradedMs: number;
  keywordMatch: string | null;
  baseLatency: number;
  jitter: number;
  hasHistoricalIncident?: boolean;
  hasLatencySpike?: boolean;
}

async function seedDemoMonitors(userId: string): Promise<void> {
  const sql = getDb();
  const nowMs = Date.now();

  const specs: SeedMonitorSpec[] = [
    {
      name: "LinkPulse API Health",
      url: "https://lnkp.vercel.app/api/health",
      method: "GET",
      expectedStatus: 200,
      degradedMs: 1200,
      keywordMatch: "ok",
      baseLatency: 148,
      jitter: 42,
    },
    {
      name: "RoleFlow API Health",
      url: "https://roleflow-two.vercel.app/api/health",
      method: "GET",
      expectedStatus: 200,
      degradedMs: 1200,
      keywordMatch: "ok",
      baseLatency: 162,
      jitter: 48,
      hasLatencySpike: true,
    },
    {
      name: "SplitLedger API Health",
      url: "https://spledger.vercel.app/api/health",
      method: "GET",
      expectedStatus: 200,
      degradedMs: 1200,
      keywordMatch: "ok",
      baseLatency: 136,
      jitter: 36,
    },
    {
      name: "GitHub REST API",
      url: "https://api.github.com/zen",
      method: "GET",
      expectedStatus: 200,
      degradedMs: 900,
      keywordMatch: null,
      baseLatency: 118,
      jitter: 34,
      hasHistoricalIncident: true,
    },
    {
      name: "Cloudflare Edge Trace",
      url: "https://1.1.1.1/cdn-cgi/trace",
      method: "GET",
      expectedStatus: 200,
      degradedMs: 600,
      keywordMatch: "fl=",
      baseLatency: 46,
      jitter: 18,
    },
  ];

  // Create a sample webhook destination (inactive demo sink or testable echo endpoint)
  const webhookId = generateId("whk");
  const webhookSecret = `whsec_${crypto.randomBytes(16).toString("hex")}`;
  await sql`
    INSERT INTO pg_webhooks (id, user_id, name, url, secret, is_active, events)
    VALUES (
      ${webhookId},
      ${userId},
      ${"Ops Incident Channel (Webhook)"},
      ${"https://httpbin.org/post"},
      ${webhookSecret},
      ${true},
      ${"monitor.down,monitor.recovered"}
    )
  `;

  // Deterministic pseudo-random helper so demo data looks clean and natural
  let seed = 4219;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (const spec of specs) {
    const monitorId = generateId("mon");
    const totalPoints = 32;
    const stepMs = 45 * 60 * 1000; // 45-minute intervals over last ~24h

    let lastStatus: "up" | "degraded" | "down" = "up";
    let lastCode = spec.expectedStatus;
    let lastLatency = spec.baseLatency;
    let lastCheckedIso = new Date(nowMs - 4 * 60 * 1000).toISOString();

    let incidentId: string | null = null;
    let incidentStartIso: string | null = null;
    let incidentEndIso: string | null = null;

    await sql`
      INSERT INTO pg_monitors (
        id, user_id, name, url, method, expected_status, timeout_ms, degraded_threshold_ms,
        interval_seconds, keyword_match, region_label, is_active, is_public,
        last_status, last_status_code, last_latency_ms, last_checked_at
      )
      VALUES (
        ${monitorId},
        ${userId},
        ${spec.name},
        ${spec.url},
        ${spec.method},
        ${spec.expectedStatus},
        ${8000},
        ${spec.degradedMs},
        ${300},
        ${spec.keywordMatch},
        ${"fra1 · Europe"},
        ${true},
        ${true},
        ${"up"},
        ${spec.expectedStatus},
        ${spec.baseLatency},
        ${lastCheckedIso}
      )
    `;

    for (let i = totalPoints - 1; i >= 0; i--) {
      const checkedAtMs = nowMs - (i * stepMs + 4 * 60 * 1000);
      const checkedIso = new Date(checkedAtMs).toISOString();
      const wave = Math.sin(i * 0.6) * (spec.jitter * 0.45);
      const noise = (nextRand() - 0.5) * spec.jitter * 1.4;
      let latency = Math.max(22, Math.round(spec.baseLatency + wave + noise));
      let isUp = true;
      let isDegraded = false;
      let statusCode: number | null = spec.expectedStatus;
      let errorMsg: string | null = null;

      // Historical resolved incident around 8 hours ago on GitHub REST API (2 consecutive checks)
      if (spec.hasHistoricalIncident && (i === 11 || i === 10)) {
        isUp = false;
        statusCode = 503;
        latency = 1840 + Math.round(nextRand() * 240);
        errorMsg = "HTTP 503 Service Unavailable (expected 200)";
        if (i === 11) {
          incidentStartIso = checkedIso;
        }
      } else if (spec.hasHistoricalIncident && i === 9) {
        incidentEndIso = checkedIso;
      }

      // Brief degraded latency spike ~5 hours ago on RoleFlow
      if (spec.hasLatencySpike && i === 7) {
        latency = spec.degradedMs + 280;
        isDegraded = true;
      }

      if (i === 0) {
        lastStatus = !isUp ? "down" : isDegraded ? "degraded" : "up";
        lastCode = statusCode ?? 0;
        lastLatency = latency;
        lastCheckedIso = checkedIso;
      }

      await sql`
        INSERT INTO pg_checks (id, monitor_id, status_code, latency_ms, is_up, is_degraded, error_message, checked_at)
        VALUES (
          ${generateId("chk")},
          ${monitorId},
          ${statusCode},
          ${latency},
          ${isUp},
          ${isDegraded},
          ${errorMsg},
          ${checkedIso}
        )
      `;
    }

    await sql`
      UPDATE pg_monitors
      SET
        last_status = ${lastStatus},
        last_status_code = ${lastCode},
        last_latency_ms = ${lastLatency},
        last_checked_at = ${lastCheckedIso}
      WHERE id = ${monitorId}
    `;

    if (spec.hasHistoricalIncident && incidentStartIso && incidentEndIso) {
      incidentId = generateId("inc");
      const durationSec = Math.max(
        60,
        Math.round((new Date(incidentEndIso).getTime() - new Date(incidentStartIso).getTime()) / 1000)
      );

      await sql`
        INSERT INTO pg_incidents (id, monitor_id, status, title, cause, started_at, resolved_at, duration_seconds)
        VALUES (
          ${incidentId},
          ${monitorId},
          ${"resolved"},
          ${`${spec.name} returned HTTP 503`},
          ${"Upstream edge returned HTTP 503 Service Unavailable across 2 consecutive probe intervals before recovering automatically."},
          ${incidentStartIso},
          ${incidentEndIso},
          ${durationSec}
        )
      `;

      // Seed matching webhook alert deliveries for the down + recovery events
      const downPayload = JSON.stringify({
        event: "monitor.down",
        monitor: { id: monitorId, name: spec.name, url: spec.url },
        incident: { id: incidentId, status: "open", cause: "HTTP 503 Service Unavailable (expected 200)" },
        timestamp: incidentStartIso,
      });
      const recPayload = JSON.stringify({
        event: "monitor.recovered",
        monitor: { id: monitorId, name: spec.name, url: spec.url },
        incident: { id: incidentId, status: "resolved", duration_seconds: durationSec },
        timestamp: incidentEndIso,
      });

      await sql`
        INSERT INTO pg_alert_deliveries (
          id, webhook_id, incident_id, monitor_id, event_type, status_code, success, response_ms, payload_preview, delivered_at
        )
        VALUES
          (${generateId("dlv")}, ${webhookId}, ${incidentId}, ${monitorId}, ${"monitor.down"}, ${200}, ${true}, ${214}, ${downPayload}, ${incidentStartIso}),
          (${generateId("dlv")}, ${webhookId}, ${incidentId}, ${monitorId}, ${"monitor.recovered"}, ${200}, ${true}, ${189}, ${recPayload}, ${incidentEndIso})
      `;
    }
  }
}
