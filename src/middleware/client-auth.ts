import crypto from "node:crypto";
import { Router, type Request, type RequestHandler, type Response } from "express";
import { getBearerToken, hasMatchingKey } from "../utils/key-auth.js";

const COOKIE_NAME = "full_proxzy_client";
const SESSION_SCOPE = "client";

interface ClientAuthOptions {
  clientKeys: string[];
  sessionSecret: string;
  sessionTtlMs: number;
  secureCookie: boolean;
}

interface SessionPayload {
  scope: string;
  iat: number;
  exp: number;
  nonce: string;
}

function base64Url(input: string | Buffer) {
  return Buffer.from(input).toString("base64url");
}

function sign(payload: string, secret: string) {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

function parseCookies(header: string | undefined) {
  const cookies = new Map<string, string>();
  if (!header) return cookies;

  for (const part of header.split(";")) {
    const [rawName, ...rawValue] = part.trim().split("=");
    if (!rawName || rawValue.length === 0) continue;
    try {
      cookies.set(rawName, decodeURIComponent(rawValue.join("=")));
    } catch {
      continue;
    }
  }

  return cookies;
}

function createSessionCookie(options: ClientAuthOptions) {
  const now = Date.now();
  const payload = base64Url(
    JSON.stringify({
      scope: SESSION_SCOPE,
      iat: now,
      exp: now + options.sessionTtlMs,
      nonce: crypto.randomBytes(16).toString("base64url")
    } satisfies SessionPayload)
  );
  const signature = sign(payload, options.sessionSecret);
  const maxAge = Math.floor(options.sessionTtlMs / 1000);
  const secure = options.secureCookie ? "; Secure" : "";
  return `${COOKIE_NAME}=${encodeURIComponent(`${payload}.${signature}`)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`;
}

function clearSessionCookie(options: ClientAuthOptions) {
  const secure = options.secureCookie ? "; Secure" : "";
  return `${COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`;
}

function verifySessionCookie(req: Request, options: ClientAuthOptions) {
  const rawCookie = parseCookies(req.header("cookie")).get(COOKIE_NAME);
  if (!rawCookie) return false;

  const [payload, signature] = rawCookie.split(".");
  if (!payload || !signature) return false;

  const expected = sign(payload, options.sessionSecret);
  if (!hasMatchingKey(signature, [expected])) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<SessionPayload>;
    return parsed.scope === SESSION_SCOPE && typeof parsed.exp === "number" && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function wantsHtml(req: Request) {
  if (req.originalUrl === "/api" || req.originalUrl.startsWith("/api/")) {
    return false;
  }
  return req.method === "GET" && (req.accepts(["html", "json"]) === "html" || req.path.endsWith(".html"));
}

function unauthorized(req: Request, res: Response, options: ClientAuthOptions) {
  if (options.clientKeys.length === 0) {
    res.status(500).json({
      error: { message: "No client keys configured", type: "server_error" }
    });
    return;
  }

  if (wantsHtml(req)) {
    const next = encodeURIComponent(req.originalUrl || "/");
    res.redirect(302, `/login?next=${next}`);
    return;
  }

  res.status(401).json({
    error: { message: "Missing or invalid client key", type: "invalid_request_error" }
  });
}

export function createClientAuth(options: ClientAuthOptions): RequestHandler {
  return (req, res, next) => {
    const bearer = getBearerToken(req.header("authorization"));
    if (hasMatchingKey(bearer, options.clientKeys) || verifySessionCookie(req, options)) {
      next();
      return;
    }

    unauthorized(req, res, options);
  };
}

export function createClientSessionRoutes(options: ClientAuthOptions) {
  const router = Router();

  router.get("/session", (req, res) => {
    res.json({ authenticated: verifySessionCookie(req, options) });
  });

  router.post("/login", (req, res) => {
    if (options.clientKeys.length === 0) {
      res.status(500).json({
        error: { message: "No client keys configured", type: "server_error" }
      });
      return;
    }

    const body = req.body as { clientKey?: unknown; next?: unknown } | undefined;
    const clientKey = typeof body?.clientKey === "string" ? body.clientKey.trim() : "";
    if (!hasMatchingKey(clientKey, options.clientKeys)) {
      res.status(401).json({
        error: { message: "Invalid client key", type: "invalid_request_error" }
      });
      return;
    }

    res.setHeader("Set-Cookie", createSessionCookie(options));
    res.json({ ok: true, next: typeof body?.next === "string" && body.next.startsWith("/") ? body.next : "/" });
  });

  router.post("/logout", (_req, res) => {
    res.setHeader("Set-Cookie", clearSessionCookie(options));
    res.json({ ok: true });
  });

  return router;
}
