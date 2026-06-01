import { Router } from "express";
import { UsageLogService } from "../services/usage-log.service.js";

interface UsageRouteDeps {
  usageLog: UsageLogService;
}

export function createUsageRoutes(deps: UsageRouteDeps) {
  const router = Router();

  router.get("/dashboard", (_req, res) => {
    res.json(deps.usageLog.summary(10));
  });

  router.get("/summary", (req, res) => {
    const rawLimit = Number.parseInt(String(req.query.limit ?? "50"), 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 0), 500) : 50;
    res.json(deps.usageLog.summary(limit));
  });

  return router;
}
