export type MonitorMethod = "GET" | "HEAD";
export type MonitorStatus = "up" | "down" | "degraded" | "paused" | "pending";
export type IncidentStatus = "open" | "resolved";

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  status_slug: string;
  status_title: string;
  status_description: string;
  created_at: string;
}

export interface MonitorRecord {
  id: string;
  user_id: string;
  name: string;
  url: string;
  method: MonitorMethod;
  expected_status: number;
  timeout_ms: number;
  degraded_threshold_ms: number;
  interval_seconds: number;
  keyword_match: string | null;
  region_label: string;
  is_active: boolean;
  is_public: boolean;
  last_status: MonitorStatus;
  last_status_code: number | null;
  last_latency_ms: number | null;
  last_error: string | null;
  last_checked_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CheckRecord {
  id: string;
  monitor_id: string;
  status_code: number | null;
  latency_ms: number;
  is_up: boolean;
  is_degraded: boolean;
  error_message: string | null;
  checked_at: string;
}

export interface IncidentRecord {
  id: string;
  monitor_id: string;
  monitor_name?: string;
  monitor_url?: string;
  status: IncidentStatus;
  title: string;
  cause: string;
  started_at: string;
  resolved_at: string | null;
  duration_seconds: number | null;
}

export interface WebhookRecord {
  id: string;
  user_id: string;
  name: string;
  url: string;
  secret_masked: string;
  is_active: boolean;
  events: string[];
  created_at: string;
}

export interface AlertDeliveryRecord {
  id: string;
  webhook_id: string;
  webhook_name?: string;
  incident_id: string | null;
  monitor_id: string | null;
  monitor_name?: string;
  event_type: string;
  status_code: number | null;
  success: boolean;
  response_ms: number;
  payload_preview: string;
  delivered_at: string;
}

export interface MonitorSummary extends MonitorRecord {
  uptime_24h: number | null;
  uptime_7d: number | null;
  avg_latency_ms: number | null;
  p50_latency_ms: number | null;
  p95_latency_ms: number | null;
  total_checks: number;
  open_incident: IncidentRecord | null;
  recent_checks: CheckRecord[];
}

export interface DashboardPayload {
  user: UserProfile;
  monitors: MonitorSummary[];
  incidents: IncidentRecord[];
  webhooks: WebhookRecord[];
  deliveries: AlertDeliveryRecord[];
  stats: {
    total_monitors: number;
    up_count: number;
    degraded_count: number;
    down_count: number;
    paused_count: number;
    overall_uptime_24h: number | null;
    avg_latency_ms: number | null;
    open_incidents: number;
    checks_last_24h: number;
  };
}
