import { Router } from "express";
import { CodexWebSocketService } from "../services/codex-websocket.service.js";
import { asyncRoute } from "../utils/async-route.js";

interface OpenAiRouteDeps {
  codexWs: CodexWebSocketService;
}

export function createOpenAiRoutes(deps: OpenAiRouteDeps) {
  const router = Router();

  router.get("/models", (_req, res) => {
    res.json(deps.codexWs.listModels());
  });

  router.post(
    "/responses",
    asyncRoute(async (req, res) => {
      await deps.codexWs.proxyResponses(req, res);
    })
  );

  router.post(
    "/chat/completions",
    asyncRoute(async (req, res) => {
      await deps.codexWs.proxyChatCompletions(req, res);
    })
  );

  return router;
}
