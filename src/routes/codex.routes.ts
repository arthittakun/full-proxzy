import { Router } from "express";
import { CodexWebSocketService } from "../services/codex-websocket.service.js";
import { RateLimitService } from "../services/rate-limit.service.js";
import { asyncRoute } from "../utils/async-route.js";

interface CodexRouteDeps {
  codexWs: CodexWebSocketService;
  rateLimits: RateLimitService;
}

export function createCodexRoutes(deps: CodexRouteDeps) {
  const router = Router();

  router.get("/models", (_req, res) => {
    res.json({ models: deps.codexWs.listModels().data });
  });

  router.get(
    "/rate-limits",
    asyncRoute(async (req, res) => {
      const latest = await deps.rateLimits.refreshCurrent(req.query.refresh === "1");
      res.json(latest ?? deps.rateLimits.latest() ?? deps.rateLimits.fallback());
    })
  );

  return router;
}
