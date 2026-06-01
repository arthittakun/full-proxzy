import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const RETENTION_MS = 10 * 60 * 1000;
const MAX_STRING_LEN = 2000;

const SENSITIVE_HEADERS = new Set(["authorization", "cookie", "set-cookie", "x-api-key", "proxy-authorization"]);

export interface RequestLogEntry {
  id: string;
  ts: string;
  endpoint: string;
  method: string;
  remote_addr?: string;
  user_agent?: string;
  request_headers?: Record<string, string>;
  request_body?: unknown;
  request_body_size_bytes?: number;
  parsed?: {
    raw_model?: string;
    upstream_model?: string;
    effort?: string;
    service_tier?: string;
    stream?: boolean;
    session_id?: string;
  };
  account_index?: number | null;
  upstream?: {
    event_count: number;
    event_types: Record<string, number>;
    first_event_ms?: number;
    last_event_ms?: number;
    silence_before_finish_ms?: number;
  };
  outcome: {
    status?: number;
    duration_ms: number;
    completed: boolean;
    error?: string | null;
    error_type?: string | null;
    usage?: unknown;
  };
}

function truncateValue(v: unknown, max = MAX_STRING_LEN): unknown {
  if (typeof v === "string") {
    return v.length > max ? `${v.slice(0, max)}…[+${v.length - max}]` : v;
  }
  if (Array.isArray(v)) return v.map((x) => truncateValue(x, max));
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      out[k] = truncateValue(val, max);
    }
    return out;
  }
  return v;
}

export function sanitizeHeaders(headers: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    const val = Array.isArray(v) ? v.join(", ") : String(v ?? "");
    if (SENSITIVE_HEADERS.has(lower)) {
      out[lower] = val ? "[REDACTED]" : "";
    } else {
      out[lower] = val;
    }
  }
  return out;
}

export function sanitizeBody(body: unknown): unknown {
  return truncateValue(body);
}

export class RequestLogService {
  constructor(private readonly logFile: string) {
    fs.mkdirSync(path.dirname(this.logFile), { recursive: true });
  }

  newId(): string {
    return crypto.randomUUID();
  }

  append(entry: RequestLogEntry) {
    const cutoff = Date.now() - RETENTION_MS;
    const fresh = this.readAll().filter((e) => Date.parse(e.ts) >= cutoff);
    fresh.push(entry);
    const data = fresh.map((e) => JSON.stringify(e)).join("\n") + "\n";
    fs.writeFileSync(this.logFile, data);
  }

  readAll(): RequestLogEntry[] {
    if (!fs.existsSync(this.logFile)) return [];
    return fs
      .readFileSync(this.logFile, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line) as RequestLogEntry;
        } catch {
          return null;
        }
      })
      .filter((entry): entry is RequestLogEntry => entry !== null);
  }

  recent(): RequestLogEntry[] {
    const cutoff = Date.now() - RETENTION_MS;
    return this.readAll().filter((entry) => Date.parse(entry.ts) >= cutoff);
  }
}
