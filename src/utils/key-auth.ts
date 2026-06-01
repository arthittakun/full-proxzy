import crypto from "node:crypto";

export function timingSafeMatch(candidate: string, configured: string) {
  const a = Buffer.from(candidate);
  const b = Buffer.from(configured);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function hasMatchingKey(candidate: string | null | undefined, configuredKeys: string[]) {
  if (!candidate) return false;
  return configuredKeys.some((configured) => timingSafeMatch(candidate, configured));
}

export function getBearerToken(authHeader: string | undefined) {
  if (!authHeader?.startsWith("Bearer ")) return null;
  return authHeader.slice("Bearer ".length).trim();
}
