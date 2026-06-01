import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/error-handler.js";
import { createApiKeyAuth } from "./middleware/api-key-auth.js";
import { createClientAuth, createClientSessionRoutes } from "./middleware/client-auth.js";
import { requestLogger } from "./middleware/request-logger.js";
import { createAuthRoutes } from "./routes/auth.routes.js";
import { createCodexRoutes } from "./routes/codex.routes.js";
import { createOpenAiRoutes } from "./routes/openai.routes.js";
import { createSettingsRoutes } from "./routes/settings.routes.js";
import { createUsageRoutes } from "./routes/usage.routes.js";
import { AccountPoolService } from "./services/account-pool.service.js";
import { CodexWebSocketService } from "./services/codex-websocket.service.js";
import { RateLimitService } from "./services/rate-limit.service.js";
import { RequestLogService } from "./services/request-log.service.js";
import { SettingsService } from "./services/settings.service.js";
import { TokenRefreshService } from "./services/token-refresh.service.js";
import { UsageLogService } from "./services/usage-log.service.js";

export function createApp() {
  const app = express();
  const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
  const clientAuthOptions = {
    clientKeys: env.CLIENT_KEYS,
    sessionSecret: env.CLIENT_SESSION_SECRET,
    sessionTtlMs: env.CLIENT_SESSION_TTL_MS,
    secureCookie: env.CLIENT_COOKIE_SECURE
  };
  app.set("etag", false);
  app.disable("x-powered-by");

  const accountPool = new AccountPoolService(env.AUTH_DIR);
  const tokenRefresh = new TokenRefreshService(accountPool);
  const rateLimits = new RateLimitService(accountPool);
  const settings = new SettingsService(env.SETTINGS_FILE);
  const usageLog = new UsageLogService(env.USAGE_LOG_FILE);
  const requestLog = new RequestLogService(env.REQUEST_LOG_FILE);
  const codexWs = new CodexWebSocketService(accountPool, rateLimits, usageLog, settings, tokenRefresh, requestLog);
  const apiKeyAuth = createApiKeyAuth(env.API_KEYS);
  const clientAuth = createClientAuth(clientAuthOptions);

  app.use(express.json({ limit: "50mb" }));
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; img-src 'self' data:; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; form-action 'self'"
    );
    if (req.path === "/health" || req.path.startsWith("/api/")) {
      res.setHeader("Cache-Control", "no-store");
    }
    next();
  });
  app.use(requestLogger());

  app.use("/client", createClientSessionRoutes(clientAuthOptions));

  app.get(["/login", "/login.html"], (_req, res) => {
    res.sendFile(path.join(publicDir, "login.html"));
  });

  app.get(["/", "/index.html"], clientAuth, (_req, res) => {
    res.sendFile(path.join(publicDir, "index.html"));
  });

  app.get(["/settings", "/settings.html"], clientAuth, (_req, res) => {
    res.sendFile(path.join(publicDir, "settings.html"));
  });

  app.get(["/docs", "/docs.html"], clientAuth, (_req, res) => {
    res.sendFile(path.join(publicDir, "docs.html"));
  });

  app.use(express.static(publicDir, { index: false }));
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  app.use("/docs/images", express.static(path.join(rootDir, "docs", "images"), { index: false }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.use("/api", clientAuth);
  app.use("/api/auth", createAuthRoutes({ accountPool, rateLimits, tokenRefresh, settings }));
  app.use("/api/codex", createCodexRoutes({ codexWs, rateLimits }));
  app.use("/api/settings", createSettingsRoutes({ settings }));
  app.use("/api/usage", createUsageRoutes({ usageLog }));
  app.use("/v1", apiKeyAuth, createOpenAiRoutes({ codexWs }));

  app.use(errorHandler);

  return app;
}
