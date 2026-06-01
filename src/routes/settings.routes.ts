import { Router } from "express";
import { SettingsService } from "../services/settings.service.js";

interface SettingsRouteDeps {
  settings: SettingsService;
}

export function createSettingsRoutes(deps: SettingsRouteDeps) {
  const router = Router();

  router.get("/", (_req, res) => {
    res.json(deps.settings.get());
  });

  router.put("/", (req, res) => {
    res.json(deps.settings.update(req.body));
  });

  return router;
}
