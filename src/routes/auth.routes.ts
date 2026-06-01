import { Router } from "express";
import { AccountPoolService } from "../services/account-pool.service.js";
import { RateLimitService } from "../services/rate-limit.service.js";
import { SettingsService } from "../services/settings.service.js";
import { TokenRefreshService } from "../services/token-refresh.service.js";
import { asyncRoute } from "../utils/async-route.js";

interface AuthRouteDeps {
  accountPool: AccountPoolService;
  rateLimits: RateLimitService;
  tokenRefresh: TokenRefreshService;
  settings: SettingsService;
}

export function createAuthRoutes(deps: AuthRouteDeps) {
  const router = Router();

  router.get("/status", (_req, res) => {
    res.json(deps.accountPool.status());
  });

  router.get(
    "/accounts",
    asyncRoute(async (req, res) => {
      await deps.rateLimits.refreshAll(req.query.refresh === "1");
      res.json(deps.accountPool.listPublic());
    })
  );

  router.post(
    "/reload",
    asyncRoute(async (_req, res) => {
      const accounts = deps.accountPool.reload();
      res.json({ ok: true, count: accounts.length, accounts });
    })
  );

  router.post(
    "/upload",
    asyncRoute(async (req, res) => {
      const data = req.body;
      if (!data || typeof data !== "object") {
        res.status(400).json({
          error: { message: "Invalid payload: request body is required", type: "invalid_request_error" }
        });
        return;
      }

      if (!data.tokens || typeof data.tokens !== "object" || !data.tokens.access_token) {
        res.status(400).json({
          error: {
            message: "Invalid auth file: tokens.access_token is required",
            type: "invalid_request_error"
          }
        });
        return;
      }

      try {
        const added = deps.accountPool.addAccount(data);
        res.json({ ok: true, account: added });
      } catch (err) {
        res.status(500).json({
          error: { message: (err as Error).message, type: "server_error" }
        });
      }
    })
  );

  router.post(
    "/refresh",
    asyncRoute(async (_req, res) => {
      res.json(await deps.tokenRefresh.refreshCurrent());
    })
  );

  router.post(
    "/refresh/all",
    asyncRoute(async (_req, res) => {
      const refreshed = await deps.tokenRefresh.refreshAll();
      res.json({ ok: true, refreshed });
    })
  );

  router.post(
    "/refresh/:index",
    asyncRoute(async (req, res) => {
      const index = Number(req.params.index);
      if (!Number.isInteger(index)) {
        res.status(400).json({
          error: { message: "index must be an integer", type: "invalid_request_error" }
        });
        return;
      }
      const result = await deps.tokenRefresh.refreshAccount(index);
      if (!result) {
        res.status(500).json({ ok: false, reason: "refresh failed" });
        return;
      }
      res.json({
        ok: true,
        index: result.index,
        lastRefresh: result.data.last_refresh ?? null
      });
    })
  );

  return router;
}
