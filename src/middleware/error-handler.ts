import type { ErrorRequestHandler } from "express";
import { HttpError } from "../utils/http-error.js";

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      error: {
        message: err.message,
        type: err.code
      }
    });
    return;
  }

  console.error("[ERROR]", err);
  const message =
    process.env.NODE_ENV === "production" ? "Internal server error" : err instanceof Error ? err.message : "Internal server error";
  res.status(500).json({
    error: {
      message,
      type: "server_error"
    }
  });
};
