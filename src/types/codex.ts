export type ReasoningEffort = "low" | "medium" | "high" | "xhigh";

export interface ParsedModel {
  rawModel: string;
  upstreamModel: string;
  effort: ReasoningEffort;
}

export interface UsageRecord {
  timestamp?: string;
  endpoint: string;
  model: string;
  upstreamModel?: string;
  effort?: ReasoningEffort;
  serviceTier?: string;
  stream: boolean;
  sessionId?: string;
  responseId?: string | null;
  accountIndex?: number | null;
  usage: TokenUsage;
}

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cached_input_tokens: number;
  reasoning_output_tokens: number;
}
