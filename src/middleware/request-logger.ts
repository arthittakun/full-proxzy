import type { Request, RequestHandler } from "express";

function getBodyModel(req: Request) {
  const body = req.body as { model?: unknown } | undefined;
  return typeof body?.model === "string" && body.model.length > 0 ? body.model : null;
}

function shouldSkip(req: Request) {
  return req.path === "/favicon.ico";
}

export function requestLogger(): RequestHandler {
  return (req, res, next) => {
    if (shouldSkip(req)) {
      next();
      return;
    }

    const startedAt = performance.now();

    res.on("finish", () => {
      const elapsedMs = Math.round(performance.now() - startedAt);
      const model = getBodyModel(req);
      const modelText = model ? ` model=${model}` : "";

      console.log(`[REQ] ${req.method} ${req.originalUrl}${modelText} -> ${res.statusCode} ${elapsedMs}ms`);
    });

    next();
  };
}
