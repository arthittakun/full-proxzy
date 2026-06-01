import fs from "node:fs";
import path from "node:path";
import type { TokenUsage, UsageRecord } from "../types/codex.js";

function emptyUsage(): TokenUsage & { requests: number } {
  return {
    requests: 0,
    input_tokens: 0,
    output_tokens: 0,
    total_tokens: 0,
    cached_input_tokens: 0,
    reasoning_output_tokens: 0
  };
}

function addUsage(target: ReturnType<typeof emptyUsage>, usage: TokenUsage) {
  target.requests += 1;
  target.input_tokens += usage.input_tokens;
  target.output_tokens += usage.output_tokens;
  target.total_tokens += usage.total_tokens;
  target.cached_input_tokens += usage.cached_input_tokens;
  target.reasoning_output_tokens += usage.reasoning_output_tokens;
}

export class UsageLogService {
  constructor(private readonly logFile: string) {
    fs.mkdirSync(path.dirname(this.logFile), { recursive: true });
  }

  append(record: UsageRecord) {
    const entry: UsageRecord = {
      ...record,
      timestamp: record.timestamp ?? new Date().toISOString()
    };

    fs.appendFileSync(this.logFile, `${JSON.stringify(entry)}\n`);
  }

  readAll(): UsageRecord[] {
    if (!fs.existsSync(this.logFile)) return [];

    return fs
      .readFileSync(this.logFile, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line) as UsageRecord;
        } catch {
          return null;
        }
      })
      .filter((record): record is UsageRecord => record !== null);
  }

  summary(limit = 50) {
    const records = this.readAll();
    const totals = emptyUsage();
    const byModel: Record<string, ReturnType<typeof emptyUsage>> = {};
    const byEndpoint: Record<string, ReturnType<typeof emptyUsage>> = {};

    for (const record of records) {
      addUsage(totals, record.usage);

      const model = record.model || record.upstreamModel || "unknown";
      const modelTotals = byModel[model] ?? emptyUsage();
      byModel[model] = modelTotals;
      addUsage(modelTotals, record.usage);

      const endpoint = record.endpoint || "unknown";
      const endpointTotals = byEndpoint[endpoint] ?? emptyUsage();
      byEndpoint[endpoint] = endpointTotals;
      addUsage(endpointTotals, record.usage);
    }

    return {
      log_file: this.logFile,
      totals,
      by_model: byModel,
      by_endpoint: byEndpoint,
      recent: records.slice(-limit).reverse()
    };
  }
}
