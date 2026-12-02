import crypto from "crypto";
import { ensureSchema, getDb, getUserById } from "./db";
import { validateExternalUrl } from "./ssrf";
import {
  computePercentile,
  generateId,
  maskSecret,
  toIsoString,
  toNullableIsoString,
} from "./utils";
import type {
  AlertDeliveryRecord,
  CheckRecord,
  DashboardPayload,
  IncidentRecord,
  MonitorMethod,
  MonitorRecord,
  MonitorStatus,
  MonitorSummary,
  UserProfile,
  WebhookRecord,
} from "./types";

function mapMonitorRow(r: Record<string, unknown>): MonitorRecord {
  return {
    id: String(r.id),
    user_id: String(r.user_id),
    name: String(r.name),
    url: String(r.url),
    method: (r.method === "HEAD" ? "HEAD" : "GET") as MonitorMethod,
    expected_status: Number(r.expected_status),
    timeout_ms: Number(r.timeout_ms),
    degraded_threshold_ms: Number(r.degraded_threshold_ms),
    interval_seconds: Number(r.interval_seconds),
    keyword_match: r.keyword_match ? String(r.keyword_match) : null,
    region_label: String(r.region_label || "fra1 · Europe"),
    is_active: Boolean(r.is_active),
    is_public: Boolean(r.is_public),
    last_status: String(r.last_status || "pending") as MonitorStatus,
    last_status_code: r.last_status_code !== null && r.last_status_code !== undefined ? Number(r.last_status_code) : null,
    last_latency_ms: r.last_latency_ms !== null && r.last_latency_ms !== undefined ? Number(r.last_latency_ms) : null,
    last_error: r.last_error ? String(r.last_error) : null,
    last_checked_at: toNullableIsoString(r.last_checked_at),
    created_at: toIsoString(r.created_at),
    updated_at: toIsoString(r.updated_at),
  };
}

function mapCheckRow(r: Record<string, unknown>): CheckRecord {
  return {
    id: String(r.id),
    monitor_id: String(r.monitor_id),
    status_code: r.status_code !== null && r.status_code !== undefined ? Number(r.status_code) : null,
    latency_ms: Number(r.latency_ms),
    is_up: Boolean(r.is_up),
    is_degraded: Boolean(r.is_degraded),
    error_message: r.error_message ? String(r.error_message) : null,
    checked_at: toIsoString(r.checked_at),
  };
}

function mapIncidentRow(r: Record<string, unknown>): IncidentRecord {
  return {
    id: String(r.id),
    monitor_id: String(r.monitor_id),
    monitor_name: r.monitor_name ? String(r.monitor_name) : undefined,
    monitor_url: r.monitor_url ? String(r.monitor_url) : undefined,
    status: (r.status === "resolved" ? "resolved" : "open") as "open" | "resolved",
    title: String(r.title),
    cause: String(r.cause),
    started_at: toIsoString(r.started_at),
    resolved_at: toNullableIsoString(r.resolved_at),
    duration_seconds:
      r.duration_seconds !== null && r.duration_seconds !== undefined ? Number(r.duration_seconds) : null,
  };
}

export interface ProbeOutcome {
  check: CheckRecord;
  monitorStatus: MonitorStatus;
  incidentOpened: IncidentRecord | null;
  incidentResolved: IncidentRecord | null;
  alertsSent: number;
}

/**
 * Executes a live server-side HTTP probe with strict SSRF protection,
 * AbortController timeout, expected status + optional body keyword verification,
 * PostgreSQL logging, automatic incident state transition, and HMAC webhook delivery.
 */
export async function runMonitorProbe(monitor: MonitorRecord): Promise<ProbeOutcome> {
  await ensureSchema();

  const urlCheck = validateExternalUrl(monitor.url);
  let statusCode: number | null = null;
  let latencyMs = 0;
  let isUp = false;
  let isDegraded = false;
  let errorMessage: string | null = null;

  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    errorMessage = urlCheck.error || "Target URL rejected by SSRF guard";
  } else {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), Math.min(Math.max(monitor.timeout_ms, 1000), 15000));
    const started = performance.now();

    try {
      const response = await fetch(urlCheck.normalizedUrl, {
        method: monitor.method,
        signal: controller.signal,
        redirect: "follow",
        cache: "no-store",
        headers: {
          "User-Agent": "PingGrid-Monitor/1.0 (+https://pinggrid.vercel.app)",
          Accept: "application/json, text/plain, text/html, */*",
        },
      });

      statusCode = response.status;
      latencyMs = Math.max(1, Math.round(performance.now() - started));

      const statusMatches = statusCode === monitor.expected_status;
      if (!statusMatches) {
        isUp = false;
        errorMessage = `HTTP ${statusCode} ${response.statusText || ""} (expected ${monitor.expected_status})`.trim();
      } else if (monitor.method === "GET" && monitor.keyword_match && monitor.keyword_match.trim().length > 0) {
        const text = (await response.text()).slice(0, 65_536);
        const needle = monitor.keyword_match.trim();
        if (!text.toLowerCase().includes(needle.toLowerCase())) {
          isUp = false;
          errorMessage = `Response body missing required keyword "${needle}"`;
        } else {
          isUp = true;
        }
      } else {
        // Drain body minimally if needed
        isUp = true;
      }

      if (isUp && latencyMs >= monitor.degraded_threshold_ms) {
        isDegraded = true;
      }
    } catch (err) {
      latencyMs = Math.max(1, Math.round(performance.now() - started));
      isUp = false;
      if (err instanceof Error && err.name === "AbortError") {
        errorMessage = `Request timed out after ${monitor.timeout_ms}ms`;
      } else {
        errorMessage = err instanceof Error ? err.message.slice(0, 220) : "Network error while probing endpoint";
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return recordProbeResult(monitor, {
    statusCode,
    latencyMs,
    isUp,
    isDegraded,
    errorMessage,
  });
}

export async function recordProbeResult(
  monitor: MonitorRecord,
  result: {
    statusCode: number | null;
    latencyMs: number;
    isUp: boolean;
    isDegraded: boolean;
    errorMessage: string | null;
  }
): Promise<ProbeOutcome> {
  const sql = getDb();
  const checkedAt = new Date().toISOString();
  const checkId = generateId("chk");

  const monitorStatus: MonitorStatus = !result.isUp
    ? "down"
    : result.isDegraded
      ? "degraded"
      : "up";

  await sql`
    INSERT INTO pg_checks (id, monitor_id, status_code, latency_ms, is_up, is_degraded, error_message, checked_at)
    VALUES (
      ${checkId},
      ${monitor.id},
      ${result.statusCode},
      ${result.latencyMs},
      ${result.isUp},
      ${result.isDegraded},
      ${result.errorMessage},
      ${checkedAt}
    )
  `;

  await sql`
    UPDATE pg_monitors
    SET
      last_status = ${monitorStatus},
      last_status_code = ${result.statusCode},
      last_latency_ms = ${result.latencyMs},
      last_error = ${result.errorMessage},
      last_checked_at = ${checkedAt},
      updated_at = NOW()
    WHERE id = ${monitor.id}
  `;

  // Prune checks beyond latest 240 per monitor to keep Neon Hobby storage super lean
  await sql`
    DELETE FROM pg_checks
    WHERE monitor_id = ${monitor.id}
      AND id NOT IN (
        SELECT id FROM pg_checks
        WHERE monitor_id = ${monitor.id}
        ORDER BY checked_at DESC
        LIMIT 240
      )
  `;

  // Incident state machine
  const openRows = (await sql`
    SELECT id, monitor_id, status, title, cause, started_at, resolved_at, duration_seconds
    FROM pg_incidents
    WHERE monitor_id = ${monitor.id} AND status = 'open'
    ORDER BY started_at DESC
    LIMIT 1
  `) as Record<string, unknown>[];

  let incidentOpened: IncidentRecord | null = null;
  let incidentResolved: IncidentRecord | null = null;
  let alertsSent = 0;

  if (!result.isUp && openRows.length === 0) {
    const incId = generateId("inc");
    const title = result.statusCode
      ? `${monitor.name} returned HTTP ${result.statusCode}`
      : `${monitor.name} unreachable`;
    const cause = result.errorMessage || "Endpoint failed health check";

    const insertedInc = (await sql`
      INSERT INTO pg_incidents (id, monitor_id, status, title, cause, started_at)
      VALUES (${incId}, ${monitor.id}, ${"open"}, ${title}, ${cause}, ${checkedAt})
      RETURNING id, monitor_id, status, title, cause, started_at, resolved_at, duration_seconds
    `) as Record<string, unknown>[];

    incidentOpened = {
      ...mapIncidentRow(insertedInc[0]),
      monitor_name: monitor.name,
      monitor_url: monitor.url,
    };

    alertsSent = await dispatchWebhooksForEvent(monitor.user_id, "monitor.down", monitor, incidentOpened);
  } else if (result.isUp && openRows.length > 0) {
    const existingInc = mapIncidentRow(openRows[0]);
    const durationSec = Math.max(
      1,
      Math.round((new Date(checkedAt).getTime() - new Date(existingInc.started_at).getTime()) / 1000)
    );

    const updatedInc = (await sql`
      UPDATE pg_incidents
      SET status = 'resolved', resolved_at = ${checkedAt}, duration_seconds = ${durationSec}
      WHERE id = ${existingInc.id}
      RETURNING id, monitor_id, status, title, cause, started_at, resolved_at, duration_seconds
    `) as Record<string, unknown>[];

    incidentResolved = {
      ...mapIncidentRow(updatedInc[0]),
      monitor_name: monitor.name,
      monitor_url: monitor.url,
    };

    alertsSent = await dispatchWebhooksForEvent(monitor.user_id, "monitor.recovered", monitor, incidentResolved);
  }

  return {
    check: {
      id: checkId,
      monitor_id: monitor.id,
      status_code: result.statusCode,
      latency_ms: result.latencyMs,
      is_up: result.isUp,
      is_degraded: result.isDegraded,
      error_message: result.errorMessage,
      checked_at: checkedAt,
    },
    monitorStatus,
    incidentOpened,
    incidentResolved,
    alertsSent,
  };
}

export async function dispatchWebhooksForEvent(
  userId: string,
  eventType: "monitor.down" | "monitor.recovered" | "webhook.test",
  monitor: { id: string; name: string; url: string } | null,
  incident: IncidentRecord | null,
  onlyWebhookId?: string
): Promise<number> {
  const sql = getDb();

  const webhookRows = onlyWebhookId
    ? ((await sql`
        SELECT id, user_id, name, url, secret, is_active, events
        FROM pg_webhooks
        WHERE user_id = ${userId} AND id = ${onlyWebhookId}
      `) as Record<string, unknown>[])
    : ((await sql`
        SELECT id, user_id, name, url, secret, is_active, events
        FROM pg_webhooks
        WHERE user_id = ${userId} AND is_active = TRUE
      `) as Record<string, unknown>[]);

  let sent = 0;

  for (const wh of webhookRows) {
    const whId = String(wh.id);
    const whUrl = String(wh.url);
    const whSecret = String(wh.secret);
    const events = String(wh.events || "")
      .split(",")
      .map((s) => s.trim());

    if (eventType !== "webhook.test" && !events.includes(eventType)) {
      continue;
    }

    const urlValidation = validateExternalUrl(whUrl);
    const payloadObj = {
      event: eventType,
      source: "PingGrid",
      monitor: monitor ? { id: monitor.id, name: monitor.name, url: monitor.url } : null,
      incident: incident
        ? {
            id: incident.id,
            status: incident.status,
            title: incident.title,
            cause: incident.cause,
            duration_seconds: incident.duration_seconds,
          }
        : null,
      timestamp: new Date().toISOString(),
    };
    const payloadJson = JSON.stringify(payloadObj);
    const signature = crypto
      .createHmac("sha256", whSecret)
      .update(payloadJson)
      .digest("hex");

    let statusCode: number | null = null;
    let success = false;
    let responseMs = 0;

    if (urlValidation.valid && urlValidation.normalizedUrl) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const t0 = performance.now();
      try {
        const res = await fetch(urlValidation.normalizedUrl, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "PingGrid-Webhook/1.0",
            "X-PingGrid-Event": eventType,
            "X-PingGrid-Signature": `sha256=${signature}`,
          },
          body: payloadJson,
        });
        statusCode = res.status;
        success = res.ok;
        responseMs = Math.max(1, Math.round(performance.now() - t0));
      } catch {
        responseMs = Math.max(1, Math.round(performance.now() - t0));
        success = false;
      } finally {
        clearTimeout(timer);
      }
    }

    const fkMonitorId = eventType === "webhook.test" ? null : (monitor?.id ?? null);

    await sql`
      INSERT INTO pg_alert_deliveries (
        id, webhook_id, incident_id, monitor_id, event_type, status_code, success, response_ms, payload_preview
      )
      VALUES (
        ${generateId("dlv")},
        ${whId},
        ${incident?.id ?? null},
        ${fkMonitorId},
        ${eventType},
        ${statusCode},
        ${success},
        ${responseMs},
        ${payloadJson.slice(0, 800)}
      )
    `;
    sent += 1;
  }

  return sent;
}

export async function runChecksForUser(userId: string, monitorId?: string): Promise<ProbeOutcome[]> {
  await ensureSchema();
  const sql = getDb();

  const rows = monitorId
    ? ((await sql`
        SELECT * FROM pg_monitors
        WHERE user_id = ${userId} AND id = ${monitorId}
      `) as Record<string, unknown>[])
    : ((await sql`
        SELECT * FROM pg_monitors
        WHERE user_id = ${userId} AND is_active = TRUE
        ORDER BY created_at ASC
      `) as Record<string, unknown>[]);

  const monitors = rows.map(mapMonitorRow);
  const outcomes = await Promise.all(monitors.map((m) => runMonitorProbe(m)));
  return outcomes;
}

export async function runScheduledGlobalChecks(limit = 30): Promise<{ checked: number; up: number; down: number }> {
  await ensureSchema();
  const sql = getDb();

  const rows = (await sql`
    SELECT * FROM pg_monitors
    WHERE is_active = TRUE
    ORDER BY last_checked_at ASC NULLS FIRST
    LIMIT ${limit}
  `) as Record<string, unknown>[];

  const monitors = rows.map(mapMonitorRow);
  const outcomes = await Promise.all(monitors.map((m) => runMonitorProbe(m)));

  let up = 0;
  let down = 0;
  for (const o of outcomes) {
    if (o.check.is_up) up += 1;
    else down += 1;
  }
  return { checked: outcomes.length, up, down };
}

function buildMonitorSummaries(
  monitors: MonitorRecord[],
  checks: CheckRecord[],
  incidents: IncidentRecord[]
): MonitorSummary[] {
  const checksByMonitor = new Map<string, CheckRecord[]>();
  for (const c of checks) {
    const list = checksByMonitor.get(c.monitor_id);
    if (list) list.push(c);
    else checksByMonitor.set(c.monitor_id, [c]);
  }

  const openIncidentByMonitor = new Map<string, IncidentRecord>();
  for (const inc of incidents) {
    if (inc.status === "open" && !openIncidentByMonitor.has(inc.monitor_id)) {
      openIncidentByMonitor.set(inc.monitor_id, inc);
    }
  }

  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
  const cutoff7d = Date.now() - 7 * 24 * 60 * 60 * 1000;

  return monitors.map((m) => {
    // checks come in descending order; reverse for chronological display
    const allDesc = checksByMonitor.get(m.id) ?? [];
    const recent32 = allDesc.slice(0, 32).reverse();

    const last24h = allDesc.filter((c) => new Date(c.checked_at).getTime() >= cutoff24h);
    const last7d = allDesc.filter((c) => new Date(c.checked_at).getTime() >= cutoff7d);

    const calcUptime = (arr: CheckRecord[]) => {
      if (arr.length === 0) return null;
      const upCount = arr.filter((c) => c.is_up).length;
      return Number(((upCount / arr.length) * 100).toFixed(2));
    };

    const latencies = allDesc
      .slice(0, 60)
      .filter((c) => c.latency_ms > 0)
      .map((c) => c.latency_ms)
      .sort((a, b) => a - b);

    const avgLatency =
      latencies.length > 0
        ? Math.round(latencies.reduce((acc, v) => acc + v, 0) / latencies.length)
        : null;

    return {
      ...m,
      uptime_24h: calcUptime(last24h.length > 0 ? last24h : allDesc),
      uptime_7d: calcUptime(last7d.length > 0 ? last7d : allDesc),
      avg_latency_ms: avgLatency,
      p50_latency_ms: computePercentile(latencies, 50),
      p95_latency_ms: computePercentile(latencies, 95),
      total_checks: allDesc.length,
      open_incident: openIncidentByMonitor.get(m.id) ?? null,
      recent_checks: recent32,
    };
  });
}

export async function getDashboardData(userId: string): Promise<DashboardPayload | null> {
  await ensureSchema();
  const user = await getUserById(userId);
  if (!user) return null;

  const sql = getDb();

  const monitorRows = (await sql`
    SELECT * FROM pg_monitors
    WHERE user_id = ${userId}
    ORDER BY created_at ASC
  `) as Record<string, unknown>[];
  const monitors = monitorRows.map(mapMonitorRow);
  const monitorIds = monitors.map((m) => m.id);

  let checks: CheckRecord[] = [];
  let incidents: IncidentRecord[] = [];

  if (monitorIds.length > 0) {
    const checkRows = (await sql`
      SELECT id, monitor_id, status_code, latency_ms, is_up, is_degraded, error_message, checked_at
      FROM pg_checks
      WHERE monitor_id = ANY(${monitorIds})
      ORDER BY checked_at DESC
      LIMIT 600
    `) as Record<string, unknown>[];
    checks = checkRows.map(mapCheckRow);

    const incRows = (await sql`
      SELECT i.id, i.monitor_id, i.status, i.title, i.cause, i.started_at, i.resolved_at, i.duration_seconds,
             m.name AS monitor_name, m.url AS monitor_url
      FROM pg_incidents i
      JOIN pg_monitors m ON m.id = i.monitor_id
      WHERE i.monitor_id = ANY(${monitorIds})
      ORDER BY i.started_at DESC
      LIMIT 40
    `) as Record<string, unknown>[];
    incidents = incRows.map(mapIncidentRow);
  }

  const webhookRows = (await sql`
    SELECT id, user_id, name, url, secret, is_active, events, created_at
    FROM pg_webhooks
    WHERE user_id = ${userId}
    ORDER BY created_at DESC
  `) as Record<string, unknown>[];

  const webhooks: WebhookRecord[] = webhookRows.map((w) => ({
    id: String(w.id),
    user_id: String(w.user_id),
    name: String(w.name),
    url: String(w.url),
    secret_masked: maskSecret(String(w.secret || "")),
    is_active: Boolean(w.is_active),
    events: String(w.events || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    created_at: toIsoString(w.created_at),
  }));

  const webhookIds = webhooks.map((w) => w.id);
  let deliveries: AlertDeliveryRecord[] = [];
  if (webhookIds.length > 0) {
    const delRows = (await sql`
      SELECT d.id, d.webhook_id, d.incident_id, d.monitor_id, d.event_type,
             d.status_code, d.success, d.response_ms, d.payload_preview, d.delivered_at,
             w.name AS webhook_name, m.name AS monitor_name
      FROM pg_alert_deliveries d
      JOIN pg_webhooks w ON w.id = d.webhook_id
      LEFT JOIN pg_monitors m ON m.id = d.monitor_id
      WHERE d.webhook_id = ANY(${webhookIds})
      ORDER BY d.delivered_at DESC
      LIMIT 30
    `) as Record<string, unknown>[];

    deliveries = delRows.map((d) => ({
      id: String(d.id),
      webhook_id: String(d.webhook_id),
      webhook_name: d.webhook_name ? String(d.webhook_name) : undefined,
      incident_id: d.incident_id ? String(d.incident_id) : null,
      monitor_id: d.monitor_id ? String(d.monitor_id) : null,
      monitor_name: d.monitor_name ? String(d.monitor_name) : undefined,
      event_type: String(d.event_type),
      status_code: d.status_code !== null && d.status_code !== undefined ? Number(d.status_code) : null,
      success: Boolean(d.success),
      response_ms: Number(d.response_ms),
      payload_preview: String(d.payload_preview || ""),
      delivered_at: toIsoString(d.delivered_at),
    }));
  }

  const summaries = buildMonitorSummaries(monitors, checks, incidents);

  let upCount = 0;
  let degradedCount = 0;
  let downCount = 0;
  let pausedCount = 0;

  for (const m of summaries) {
    if (!m.is_active || m.last_status === "paused") pausedCount += 1;
    else if (m.last_status === "down") downCount += 1;
    else if (m.last_status === "degraded") degradedCount += 1;
    else if (m.last_status === "up") upCount += 1;
  }

  const uptimeVals = summaries.map((m) => m.uptime_24h).filter((v): v is number => v !== null);
  const overallUptime =
    uptimeVals.length > 0
      ? Number((uptimeVals.reduce((a, b) => a + b, 0) / uptimeVals.length).toFixed(2))
      : null;

  const latVals = summaries.map((m) => m.avg_latency_ms).filter((v): v is number => v !== null);
  const avgLatency =
    latVals.length > 0 ? Math.round(latVals.reduce((a, b) => a + b, 0) / latVals.length) : null;

  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
  const checksLast24h = checks.filter((c) => new Date(c.checked_at).getTime() >= cutoff24h).length;

  return {
    user,
    monitors: summaries,
    incidents,
    webhooks,
    deliveries,
    stats: {
      total_monitors: summaries.length,
      up_count: upCount,
      degraded_count: degradedCount,
      down_count: downCount,
      paused_count: pausedCount,
      overall_uptime_24h: overallUptime,
      avg_latency_ms: avgLatency,
      open_incidents: incidents.filter((i) => i.status === "open").length,
      checks_last_24h: checksLast24h,
    },
  };
}

export interface PublicStatusPayload {
  title: string;
  description: string;
  slug: string;
  overall_status: "operational" | "degraded" | "outage" | "empty";
  overall_uptime_24h: number | null;
  avg_latency_ms: number | null;
  monitors: MonitorSummary[];
  incidents: IncidentRecord[];
  generated_at: string;
}

export async function getPublicStatusPageData(slug: string): Promise<PublicStatusPayload | null> {
  await ensureSchema();
  const sql = getDb();

  const userRows = (await sql`
    SELECT id, email, name, status_slug, status_title, status_description, created_at
    FROM pg_users
    WHERE status_slug = ${slug}
    LIMIT 1
  `) as Record<string, unknown>[];

  if (userRows.length === 0) return null;

  const user: UserProfile = {
    id: String(userRows[0].id),
    email: String(userRows[0].email),
    name: String(userRows[0].name),
    status_slug: String(userRows[0].status_slug),
    status_title: String(userRows[0].status_title),
    status_description: String(userRows[0].status_description),
    created_at: toIsoString(userRows[0].created_at),
  };

  const monitorRows = (await sql`
    SELECT * FROM pg_monitors
    WHERE user_id = ${user.id} AND is_public = TRUE
    ORDER BY created_at ASC
  `) as Record<string, unknown>[];

  const monitors = monitorRows.map(mapMonitorRow);
  const monitorIds = monitors.map((m) => m.id);

  let checks: CheckRecord[] = [];
  let incidents: IncidentRecord[] = [];

  if (monitorIds.length > 0) {
    const checkRows = (await sql`
      SELECT id, monitor_id, status_code, latency_ms, is_up, is_degraded, error_message, checked_at
      FROM pg_checks
      WHERE monitor_id = ANY(${monitorIds})
      ORDER BY checked_at DESC
      LIMIT 400
    `) as Record<string, unknown>[];
    checks = checkRows.map(mapCheckRow);

    const incRows = (await sql`
      SELECT i.id, i.monitor_id, i.status, i.title, i.cause, i.started_at, i.resolved_at, i.duration_seconds,
             m.name AS monitor_name, m.url AS monitor_url
      FROM pg_incidents i
      JOIN pg_monitors m ON m.id = i.monitor_id
      WHERE i.monitor_id = ANY(${monitorIds})
      ORDER BY i.started_at DESC
      LIMIT 20
    `) as Record<string, unknown>[];
    incidents = incRows.map(mapIncidentRow);
  }

  const summaries = buildMonitorSummaries(monitors, checks, incidents);
  const active = summaries.filter((m) => m.is_active);

  let overallStatus: PublicStatusPayload["overall_status"] = "empty";
  if (active.length > 0) {
    if (active.some((m) => m.last_status === "down")) overallStatus = "outage";
    else if (active.some((m) => m.last_status === "degraded")) overallStatus = "degraded";
    else overallStatus = "operational";
  }

  const uptimeVals = active.map((m) => m.uptime_24h).filter((v): v is number => v !== null);
  const overallUptime =
    uptimeVals.length > 0
      ? Number((uptimeVals.reduce((a, b) => a + b, 0) / uptimeVals.length).toFixed(2))
      : null;

  const latVals = active.map((m) => m.avg_latency_ms).filter((v): v is number => v !== null);
  const avgLatency =
    latVals.length > 0 ? Math.round(latVals.reduce((a, b) => a + b, 0) / latVals.length) : null;

  return {
    title: user.status_title,
    description: user.status_description,
    slug: user.status_slug,
    overall_status: overallStatus,
    overall_uptime_24h: overallUptime,
    avg_latency_ms: avgLatency,
    monitors: summaries,
    incidents,
    generated_at: new Date().toISOString(),
  };
}
