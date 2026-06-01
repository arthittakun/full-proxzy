import type { RequestHandler } from "express";
import { getBearerToken, hasMatchingKey } from "../utils/key-auth.js";

export function createApiKeyAuth(apiKeys: string[]): RequestHandler {
  return (req, res, next) => {
    if (apiKeys.length === 0) {
      res.status(500).json({
        error: { message: "No API keys configured", type: "server_error" }
      });
      return;
    }

    const key = getBearerToken(req.header("authorization"));
    if (!key) {
      res.status(401).json({
        error: { message: "Missing API key", type: "invalid_request_error" }
      });
      return;
    }

    if (!hasMatchingKey(key, apiKeys)) {
      res.status(401).json({
        error: { message: "Invalid API key", type: "invalid_request_error" }
      });
      return;
    }

    next();
  };
}
