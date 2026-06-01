import crypto from "node:crypto";
import type { Request, Response } from "express";
import { WebSocket } from "ws";
import { env } from "../config/env.js";
import type { OpenAiModelsResponse } from "../types/openai.js";
import type { ParsedModel, ReasoningEffort, TokenUsage } from "../types/codex.js";
import { HttpError } from "../utils/http-error.js";
import { AccountPoolService } from "./account-pool.service.js";
import { RateLimitService } from "./rate-limit.service.js";
import { RequestLogService, sanitizeBody, sanitizeHeaders } from "./request-log.service.js";
import { SettingsService } from "./settings.service.js";
import { TokenRefreshService } from "./token-refresh.service.js";
import { UsageLogService } from "./usage-log.service.js";

const API_BASE = "wss://chatgpt.com/backend-api/codex/responses";
const CLIENT_VERSION = "0.135.0";

const EFFORT_SUFFIXES: Array<[string, ReasoningEffort]> = [
  ["-xhigh", "xhigh"],
  ["-high", "high"],
  ["-medium", "medium"],
  ["-low", "low"]
];

interface ChatMessage {
  role: string;
  content: unknown;
}

interface ChatCompletionsBody {
  model?: string;
  stream?: boolean;
  messages?: ChatMessage[];
  reasoning?: { effort?: ReasoningEffort };
  service_tier?: unknown;
}

type UpstreamServiceTier = "priority" | "flex";

function numeric(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function normalizeUsage(usage: unknown): TokenUsage | null {
  if (!usage || typeof usage !== "object") return null;
  const u = usage as {
    input_tokens?: unknown;
    prompt_tokens?: unknown;
    output_tokens?: unknown;
    completion_tokens?: unknown;
    total_tokens?: unknown;
    input_tokens_details?: { cached_tokens?: unknown };
    prompt_tokens_details?: { cached_tokens?: unknown };
    output_tokens_details?: { reasoning_tokens?: unknown };
    completion_tokens_details?: { reasoning_tokens?: unknown };
    cached_input_tokens?: unknown;
    cached_tokens?: unknown;
    reasoning_tokens?: unknown;
  };

  const inputTokens = numeric(u.input_tokens ?? u.prompt_tokens);
  const outputTokens = numeric(u.output_tokens ?? u.completion_tokens);
  const totalTokens = numeric(u.total_tokens ?? inputTokens + outputTokens);
  const cachedInputTokens = numeric(
    u.input_tokens_details?.cached_tokens ??
      u.prompt_tokens_details?.cached_tokens ??
      u.cached_input_tokens ??
      u.cached_tokens
  );
  const reasoningOutputTokens = numeric(
    u.output_tokens_details?.reasoning_tokens ??
      u.completion_tokens_details?.reasoning_tokens ??
      u.reasoning_tokens
  );

  if (inputTokens === 0 && outputTokens === 0 && totalTokens === 0 && cachedInputTokens === 0 && reasoningOutputTokens === 0) {
    return null;
  }

  return {
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    total_tokens: totalTokens,
    cached_input_tokens: cachedInputTokens,
    reasoning_output_tokens: reasoningOutputTokens
  };
}

function extractUsage(evt: unknown) {
  if (!evt || typeof evt !== "object") return null;
  const event = evt as { response?: { usage?: unknown }; usage?: unknown };
  return normalizeUsage(event.response?.usage ?? event.usage);
}

function toChatUsage(usage: TokenUsage | null) {
  return {
    prompt_tokens: usage?.input_tokens ?? 0,
    completion_tokens: usage?.output_tokens ?? 0,
    total_tokens: usage?.total_tokens ?? 0,
    prompt_tokens_details: { cached_tokens: usage?.cached_input_tokens ?? 0 },
    completion_tokens_details: { reasoning_tokens: usage?.reasoning_output_tokens ?? 0 }
  };
}

function contentToText(content: unknown) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part) {
          const text = (part as { text?: unknown }).text;
          return typeof text === "string" ? text : "";
        }
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  return String(content ?? "");
}

function toUpstreamServiceTier(value: unknown): UpstreamServiceTier | undefined {
  if (value === "fast" || value === "priority") return "priority";
  if (value === "flex") return "flex";
  return undefined;
}

export class CodexWebSocketService {
  constructor(
    private readonly accountPool: AccountPoolService,
    private readonly rateLimits: RateLimitService,
    private readonly usageLog: UsageLogService,
    private readonly settings: SettingsService,
    private readonly tokenRefresh: TokenRefreshService,
    private readonly requestLog: RequestLogService
  ) {}

  private async pickAccount() {
    await this.rateLimits.refreshAll(false);
    const selected = this.accountPool.selectForRequest(this.settings.get().accountMode);
    if (!selected) return null;
    return this.tokenRefresh.ensureFresh(selected);
  }

  parseModel(rawModel = env.DEFAULT_MODEL): ParsedModel {
    for (const [suffix, effort] of EFFORT_SUFFIXES) {
      if (rawModel.endsWith(suffix)) {
        return {
          rawModel,
          upstreamModel: rawModel.slice(0, -suffix.length),
          effort
        };
      }
    }

    return {
      rawModel,
      upstreamModel: rawModel,
      effort: "medium"
    };
  }

  listModels(): OpenAiModelsResponse {
    return {
      object: "list",
      data: env.ALLOWED_MODELS.map((id) => ({
        id,
        object: "model",
        created: Math.floor(Date.now() / 1000),
        owned_by: "full-proxzy"
      }))
    };
  }

  async proxyResponses(req: Request, res: Response) {
    const logId = this.requestLog.newId();
    const logStart = performance.now();
    const reqBodyRaw = JSON.stringify(req.body ?? {});

    const account = await this.pickAccount();
    const auth = account?.data;
    if (!account || !auth?.tokens?.access_token) {
      this.requestLog.append({
        id: logId,
        ts: new Date().toISOString(),
        endpoint: "/v1/responses",
        method: req.method,
        remote_addr: req.ip,
        user_agent: req.headers["user-agent"]?.toString(),
        request_headers: sanitizeHeaders(req.headers as Record<string, unknown>),
        request_body: sanitizeBody(req.body),
        request_body_size_bytes: Buffer.byteLength(reqBodyRaw),
        account_index: null,
        outcome: {
          status: 503,
          duration_ms: Math.round(performance.now() - logStart),
          completed: false,
          error: "Upstream not authenticated. Login required.",
          error_type: "server_error"
        }
      });
      throw new HttpError(503, "Upstream not authenticated. Login required.", "server_error");
    }

    const body = req.body as Record<string, unknown>;
    const rawModel = typeof body.model === "string" ? body.model : env.DEFAULT_MODEL;
    const parsedModel = this.parseModel(rawModel);
    const bodyReasoning = body.reasoning && typeof body.reasoning === "object" ? (body.reasoning as Record<string, unknown>) : {};
    const effort = (typeof bodyReasoning.effort === "string" ? bodyReasoning.effort : parsedModel.effort) as ReasoningEffort;
    const serviceTier = toUpstreamServiceTier(body.service_tier ?? this.settings.get().serviceTier);
    const useStream = body.stream !== false;
    const sessionId = crypto.randomUUID();
    const turnMetadata = JSON.stringify({
      session_id: sessionId,
      thread_source: "user",
      turn_id: "",
      sandbox: "seatbelt"
    });

    const bodyClientMetadata =
      body.client_metadata && typeof body.client_metadata === "object" ? (body.client_metadata as Record<string, unknown>) : {};

    const codexPayload = {
      type: "response.create",
      ...body,
      model: parsedModel.upstreamModel,
      reasoning: { ...bodyReasoning, effort },
      service_tier: serviceTier,
      client_metadata: {
        ...bodyClientMetadata,
        "x-codex-installation-id": bodyClientMetadata["x-codex-installation-id"] ?? crypto.randomUUID(),
        "x-codex-window-id": bodyClientMetadata["x-codex-window-id"] ?? `${sessionId}:0`,
        "x-codex-turn-metadata": bodyClientMetadata["x-codex-turn-metadata"] ?? turnMetadata
      }
    };

    const wsHeaders: Record<string, string> = {
      Host: "chatgpt.com",
      "chatgpt-account-id": auth.tokens.account_id ?? "",
      authorization: `Bearer ${auth.tokens.access_token}`,
      "user-agent": `codex-tui/${CLIENT_VERSION} (Mac OS 26.3.1; arm64) Apple_Terminal/466 (codex-tui; ${CLIENT_VERSION})`,
      originator: "codex-tui",
      "openai-beta": "responses_websockets=2026-02-06",
      version: CLIENT_VERSION,
      "x-codex-beta-features": "terminal_resize_reflow",
      "x-codex-turn-metadata": turnMetadata,
      "x-client-request-id": sessionId,
      session_id: sessionId,
      "x-codex-window-id": `${sessionId}:0`
    };

    console.log(
      `[RESPONSES] ${useStream ? "stream" : "sync"} model=${rawModel} upstream=${parsedModel.upstreamModel} effort=${effort} tier=${serviceTier ?? "default"} account=${account.index}`
    );

    if (useStream) {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders();
    }

    let logOutcomeStatus: number | undefined;
    let logOutcomeError: string | null = null;
    let logOutcomeErrorType: string | null = null;
    let logUsage: unknown = null;
    let eventCount = 0;
    const eventTypes: Record<string, number> = {};
    let firstEventMs: number | undefined;
    let lastEventMs: number | undefined;
    let logCompleted = false;

    await new Promise<void>((resolve) => {
      const upstream = new WebSocket(API_BASE, { headers: wsHeaders });
      let finished = false;
      let completedResponse: unknown = null;

      let idleTimer: NodeJS.Timeout;
      const resetIdle = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          sendError(504, "Upstream idle timeout");
        }, 600_000);
      };

      const wsPing = setInterval(() => {
        if (upstream.readyState === WebSocket.OPEN) {
          try { upstream.ping(); } catch { /* noop */ }
        }
      }, 30_000);

      const sseKeepalive = useStream
        ? setInterval(() => {
            try { res.write(": keepalive\n\n"); } catch { /* noop */ }
          }, 15_000)
        : null;

      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(idleTimer);
        clearInterval(wsPing);
        if (sseKeepalive) clearInterval(sseKeepalive);
        try {
          upstream.close();
        } catch {
          // noop
        }
        resolve();
      };

      const sendError = (statusCode: number, message: string, type = "server_error") => {
        if (finished) return;
        logOutcomeStatus = statusCode;
        logOutcomeError = message;
        logOutcomeErrorType = type;
        const payload = { error: { message, type } };
        if (useStream) {
          res.write(`event: error\ndata: ${JSON.stringify(payload)}\n\n`);
          res.end();
        } else {
          res.status(statusCode).json(payload);
        }
        finish();
      };

      resetIdle();

      upstream.on("open", () => {
        upstream.send(JSON.stringify(codexPayload));
      });

      upstream.on("pong", resetIdle);

      upstream.on("message", (raw) => {
        if (finished) return;
        resetIdle();
        const str = raw.toString();

        let evt: {
          type?: string;
          response?: { id?: string; usage?: unknown };
          error?: { message?: string; type?: string };
          message?: string;
        };
        try {
          evt = JSON.parse(str) as typeof evt;
        } catch {
          if (useStream) res.write(`data: ${str}\n\n`);
          return;
        }

        const evtType = evt.type ?? "unknown";
        eventCount += 1;
        eventTypes[evtType] = (eventTypes[evtType] ?? 0) + 1;
        const elapsed = performance.now() - logStart;
        if (firstEventMs === undefined) firstEventMs = elapsed;
        lastEventMs = elapsed;

        if (evt.type === "error") {
          const message = evt.error?.message ?? evt.message ?? "Upstream error";
          const type = evt.error?.type ?? "upstream_error";
          sendError(502, message, type);
          return;
        }

        if (useStream) {
          res.write(`event: ${evt.type ?? "message"}\ndata: ${str}\n\n`);
        }

        if (evt.type === "response.completed" || evt.type === "response.done") {
          completedResponse = evt.response ?? evt;
          const usage = extractUsage(evt);
          if (usage) {
            logUsage = usage;
            this.usageLog.append({
              endpoint: "/v1/responses",
              model: rawModel,
              upstreamModel: parsedModel.upstreamModel,
              effort,
              serviceTier: serviceTier ?? "default",
              stream: useStream,
              sessionId,
              responseId: evt.response?.id,
              accountIndex: account.index,
              usage
            });
          }

          if (useStream) {
            res.end();
          } else {
            res.json(completedResponse);
          }
          logOutcomeStatus = useStream ? 200 : 200;
          logCompleted = true;
          finish();
        }
      });

      upstream.on("error", (err) => {
        sendError(502, err.message);
      });

      upstream.on("close", () => {
        if (finished) return;
        sendError(502, "Upstream closed unexpectedly");
      });

      upstream.on("unexpected-response", (_request, upstreamResponse) => {
        sendError(upstreamResponse.statusCode ?? 502, `Upstream HTTP ${upstreamResponse.statusCode ?? 502}`);
      });
    });

    this.requestLog.append({
      id: logId,
      ts: new Date().toISOString(),
      endpoint: "/v1/responses",
      method: req.method,
      remote_addr: req.ip,
      user_agent: req.headers["user-agent"]?.toString(),
      request_headers: sanitizeHeaders(req.headers as Record<string, unknown>),
      request_body: sanitizeBody(req.body),
      request_body_size_bytes: Buffer.byteLength(reqBodyRaw),
      parsed: {
        raw_model: rawModel,
        upstream_model: parsedModel.upstreamModel,
        effort,
        service_tier: serviceTier ?? "default",
        stream: useStream,
        session_id: sessionId
      },
      account_index: account.index,
      upstream: {
        event_count: eventCount,
        event_types: eventTypes,
        first_event_ms: firstEventMs,
        last_event_ms: lastEventMs,
        silence_before_finish_ms:
          lastEventMs !== undefined ? Math.max(0, Math.round(performance.now() - logStart - lastEventMs)) : undefined
      },
      outcome: {
        status: logOutcomeStatus ?? (logCompleted ? 200 : undefined),
        duration_ms: Math.round(performance.now() - logStart),
        completed: logCompleted,
        error: logOutcomeError,
        error_type: logOutcomeErrorType,
        usage: logUsage
      }
    });
  }

  async proxyChatCompletions(req: Request, res: Response) {
    const logId = this.requestLog.newId();
    const logStart = performance.now();
    const reqBodyRaw = JSON.stringify(req.body ?? {});

    const failEarly = (status: number, message: string, type: string) => {
      this.requestLog.append({
        id: logId,
        ts: new Date().toISOString(),
        endpoint: "/v1/chat/completions",
        method: req.method,
        remote_addr: req.ip,
        user_agent: req.headers["user-agent"]?.toString(),
        request_headers: sanitizeHeaders(req.headers as Record<string, unknown>),
        request_body: sanitizeBody(req.body),
        request_body_size_bytes: Buffer.byteLength(reqBodyRaw),
        outcome: {
          status,
          duration_ms: Math.round(performance.now() - logStart),
          completed: false,
          error: message,
          error_type: type
        }
      });
    };

    const account = await this.pickAccount();
    const auth = account?.data;
    if (!account || !auth?.tokens?.access_token) {
      failEarly(503, "Upstream not authenticated. Login required.", "server_error");
      throw new HttpError(503, "Upstream not authenticated. Login required.", "server_error");
    }

    const body = req.body as ChatCompletionsBody;
    const messages = body.messages;
    if (!Array.isArray(messages) || messages.length === 0) {
      failEarly(400, "messages is required", "invalid_request_error");
      throw new HttpError(400, "messages is required", "invalid_request_error");
    }

    const rawModel = body.model ?? env.DEFAULT_MODEL;
    const parsedModel = this.parseModel(rawModel);
    const effort = body.reasoning?.effort ?? parsedModel.effort;
    const serviceTier = toUpstreamServiceTier(body.service_tier ?? this.settings.get().serviceTier);
    const useStream = body.stream === true;
    const sessionId = crypto.randomUUID();
    const responseId = `chatcmpl-${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
    const created = Math.floor(Date.now() / 1000);

    const systemMessage = messages.find((message) => message.role === "system");
    const instructions = systemMessage
      ? contentToText(systemMessage.content)
      : "You are a helpful coding assistant. Respond in the same language the user writes in.";

    const input = messages
      .filter((message) => message.role !== "system")
      .map((message) => ({
        type: "message",
        role: message.role === "assistant" ? "assistant" : "user",
        content: [{ type: "input_text", text: contentToText(message.content) }]
      }));

    const turnMetadata = JSON.stringify({
      session_id: sessionId,
      thread_source: "user",
      turn_id: "",
      sandbox: "seatbelt"
    });

    const codexPayload = {
      type: "response.create",
      model: parsedModel.upstreamModel,
      instructions,
      input,
      reasoning: { effort },
      service_tier: serviceTier,
      store: false,
      stream: true,
      include: ["reasoning.encrypted_content"],
      prompt_cache_key: sessionId,
      text: { verbosity: "low" },
      client_metadata: {
        "x-codex-installation-id": crypto.randomUUID(),
        "x-codex-window-id": `${sessionId}:0`,
        "x-codex-turn-metadata": turnMetadata
      }
    };

    const wsHeaders: Record<string, string> = {
      Host: "chatgpt.com",
      "chatgpt-account-id": auth.tokens.account_id ?? "",
      authorization: `Bearer ${auth.tokens.access_token}`,
      "user-agent": `codex-tui/${CLIENT_VERSION} (Mac OS 26.3.1; arm64) Apple_Terminal/466 (codex-tui; ${CLIENT_VERSION})`,
      originator: "codex-tui",
      "openai-beta": "responses_websockets=2026-02-06",
      version: CLIENT_VERSION,
      "x-codex-beta-features": "terminal_resize_reflow",
      "x-codex-turn-metadata": turnMetadata,
      "x-client-request-id": sessionId,
      session_id: sessionId,
      "x-codex-window-id": `${sessionId}:0`
    };

    console.log(
      `[CHAT] ${useStream ? "stream" : "sync"} model=${rawModel} upstream=${parsedModel.upstreamModel} effort=${effort} tier=${serviceTier ?? "default"} account=${account.index}`
    );

    if (useStream) {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders();
    }

    let logOutcomeStatus: number | undefined;
    let logOutcomeError: string | null = null;
    let logOutcomeErrorType: string | null = null;
    let logUsage: unknown = null;
    let eventCount = 0;
    const eventTypes: Record<string, number> = {};
    let firstEventMs: number | undefined;
    let lastEventMs: number | undefined;
    let logCompleted = false;

    await new Promise<void>((resolve) => {
      const upstream = new WebSocket(API_BASE, { headers: wsHeaders });
      let fullContent = "";
      let completedUsage: TokenUsage | null = null;
      let finished = false;

      let idleTimer: NodeJS.Timeout;
      const resetIdle = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          sendError(504, "Upstream idle timeout");
        }, 600_000);
      };

      const wsPing = setInterval(() => {
        if (upstream.readyState === WebSocket.OPEN) {
          try { upstream.ping(); } catch { /* noop */ }
        }
      }, 30_000);

      const sseKeepalive = useStream
        ? setInterval(() => {
            try { res.write(": keepalive\n\n"); } catch { /* noop */ }
          }, 15_000)
        : null;

      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(idleTimer);
        clearInterval(wsPing);
        if (sseKeepalive) clearInterval(sseKeepalive);
        try {
          upstream.close();
        } catch {
          // noop
        }
        resolve();
      };

      const sendError = (statusCode: number, message: string, type = "server_error") => {
        if (finished) return;
        logOutcomeStatus = statusCode;
        logOutcomeError = message;
        logOutcomeErrorType = type;
        if (useStream) {
          res.write(`data: ${JSON.stringify({ error: { message, type } })}\n\n`);
          res.write("data: [DONE]\n\n");
          res.end();
        } else {
          res.status(statusCode).json({ error: { message, type } });
        }
        finish();
      };

      resetIdle();

      upstream.on("open", () => {
        upstream.send(JSON.stringify(codexPayload));
      });

      upstream.on("pong", resetIdle);

      upstream.on("message", (raw) => {
        if (finished) return;
        resetIdle();

        let evt: {
          type?: string;
          delta?: string;
          response?: { id?: string; usage?: unknown };
          error?: { message?: string; type?: string };
          message?: string;
        };
        try {
          evt = JSON.parse(raw.toString()) as typeof evt;
        } catch {
          return;
        }

        const evtType = evt.type ?? "unknown";
        eventCount += 1;
        eventTypes[evtType] = (eventTypes[evtType] ?? 0) + 1;
        const elapsed = performance.now() - logStart;
        if (firstEventMs === undefined) firstEventMs = elapsed;
        lastEventMs = elapsed;

        if (evt.type === "response.output_text.delta" && evt.delta) {
          fullContent += evt.delta;
          if (useStream) {
            const chunk = {
              id: responseId,
              object: "chat.completion.chunk",
              created,
              model: rawModel,
              choices: [{ index: 0, delta: { content: evt.delta }, finish_reason: null }]
            };
            res.write(`data: ${JSON.stringify(chunk)}\n\n`);
          }
        }

        if (evt.type === "response.completed" || evt.type === "response.done") {
          completedUsage = extractUsage(evt);
          if (completedUsage) {
            logUsage = completedUsage;
            this.usageLog.append({
              endpoint: "/v1/chat/completions",
              model: rawModel,
              upstreamModel: parsedModel.upstreamModel,
              effort,
              serviceTier: serviceTier ?? "default",
              stream: useStream,
              sessionId,
              responseId,
              accountIndex: account.index,
              usage: completedUsage
            });
          }

          if (useStream) {
            const finalChunk = {
              id: responseId,
              object: "chat.completion.chunk",
              created,
              model: rawModel,
              choices: [{ index: 0, delta: {}, finish_reason: "stop" }]
            };
            res.write(`data: ${JSON.stringify(finalChunk)}\n\n`);
            res.write("data: [DONE]\n\n");
            res.end();
          } else {
            res.json({
              id: responseId,
              object: "chat.completion",
              created,
              model: rawModel,
              choices: [
                {
                  index: 0,
                  message: { role: "assistant", content: fullContent },
                  finish_reason: "stop"
                }
              ],
              usage: toChatUsage(completedUsage)
            });
          }

          logOutcomeStatus = 200;
          logCompleted = true;
          console.log(`[CHAT] done chars=${fullContent.length}`);
          finish();
        }

        if (evt.type === "error") {
          const message = evt.error?.message ?? evt.message ?? "Upstream error";
          const type = evt.error?.type ?? "upstream_error";
          sendError(502, message, type);
        }
      });

      upstream.on("error", (err) => {
        sendError(502, err.message);
      });

      upstream.on("close", () => {
        if (finished) return;
        if (fullContent && !useStream) {
          res.json({
            id: responseId,
            object: "chat.completion",
            created,
            model: rawModel,
            choices: [{ index: 0, message: { role: "assistant", content: fullContent }, finish_reason: "stop" }],
            usage: toChatUsage(completedUsage)
          });
          logOutcomeStatus = 200;
          logCompleted = true;
          finish();
          return;
        }
        sendError(502, "Upstream closed unexpectedly");
      });

      upstream.on("unexpected-response", (_request, upstreamResponse) => {
        sendError(upstreamResponse.statusCode ?? 502, `Upstream HTTP ${upstreamResponse.statusCode ?? 502}`);
      });
    });

    this.requestLog.append({
      id: logId,
      ts: new Date().toISOString(),
      endpoint: "/v1/chat/completions",
      method: req.method,
      remote_addr: req.ip,
      user_agent: req.headers["user-agent"]?.toString(),
      request_headers: sanitizeHeaders(req.headers as Record<string, unknown>),
      request_body: sanitizeBody(req.body),
      request_body_size_bytes: Buffer.byteLength(reqBodyRaw),
      parsed: {
        raw_model: rawModel,
        upstream_model: parsedModel.upstreamModel,
        effort,
        service_tier: serviceTier ?? "default",
        stream: useStream,
        session_id: sessionId
      },
      account_index: account.index,
      upstream: {
        event_count: eventCount,
        event_types: eventTypes,
        first_event_ms: firstEventMs,
        last_event_ms: lastEventMs,
        silence_before_finish_ms:
          lastEventMs !== undefined ? Math.max(0, Math.round(performance.now() - logStart - lastEventMs)) : undefined
      },
      outcome: {
        status: logOutcomeStatus ?? (logCompleted ? 200 : undefined),
        duration_ms: Math.round(performance.now() - logStart),
        completed: logCompleted,
        error: logOutcomeError,
        error_type: logOutcomeErrorType,
        usage: logUsage
      }
    });
  }
}
