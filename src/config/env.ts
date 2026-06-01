import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";
import { DEFAULT_ALLOWED_MODELS } from "./models.js";

dotenv.config();

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(3456),
  HOST: z.string().default("127.0.0.1"),
  PUBLIC_BASE_URL: z.string().url().default("http://localhost:3456"),
  AUTH_DIR: z.string().default("./auth"),
  DATA_DIR: z.string().default("./data"),
  API_KEYS: z.string().default(""),
  CLIENT_KEYS: z.string().default(""),
  CLIENT_SESSION_SECRET: z.string().default(""),
  CLIENT_SESSION_TTL_HOURS: z.coerce.number().positive().default(12),
  DEFAULT_MODEL: z.string().default("gpt-5.5"),
  ALLOWED_MODELS: z.string().default(DEFAULT_ALLOWED_MODELS.join(","))
});

const parsed = schema.parse(process.env);
const dataDir = path.resolve(parsed.DATA_DIR);

function splitCsv(value: string) {
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

export const env = {
  ...parsed,
  PUBLIC_BASE_URL: parsed.PUBLIC_BASE_URL.replace(/\/$/, ""),
  AUTH_DIR: path.resolve(parsed.AUTH_DIR),
  DATA_DIR: dataDir,
  RATE_LIMITS_CACHE_FILE: path.join(dataDir, "rate_limits_cache.json"),
  USAGE_LOG_FILE: path.join(dataDir, "usage_log.jsonl"),
  REQUEST_LOG_FILE: path.join(dataDir, "request_log.jsonl"),
  SETTINGS_FILE: path.join(dataDir, "settings.json"),
  API_KEYS: splitCsv(parsed.API_KEYS),
  CLIENT_KEYS: splitCsv(parsed.CLIENT_KEYS),
  CLIENT_SESSION_SECRET:
    parsed.CLIENT_SESSION_SECRET ||
    Buffer.from(`full-proxzy-client-session:${parsed.CLIENT_KEYS}`).toString("base64url"),
  CLIENT_SESSION_TTL_MS: parsed.CLIENT_SESSION_TTL_HOURS * 60 * 60 * 1000,
  CLIENT_COOKIE_SECURE: parsed.PUBLIC_BASE_URL.startsWith("https://"),
  ALLOWED_MODELS: splitCsv(parsed.ALLOWED_MODELS)
};
