import fs from "node:fs";
import path from "node:path";
import type { AuthAccount, AuthFile } from "../types/auth.js";

export interface PublicAuthAccount {
  index: number;
  fileName: string;
  email: string;
  plan: string;
  isActive: boolean;
  rateLimits: unknown | null;
  limitedAt: number | null;
}

function extractFileNumber(fileName: string): number | null {
  const base = fileName.replace(/\.json$/i, "");
  const match = base.match(/(\d+)/);
  if (!match || match[1] === undefined) return null;
  const n = parseInt(match[1], 10);
  return Number.isFinite(n) ? n : null;
}

export class AccountPoolService {
  private accounts: AuthAccount[] = [];
  private activeIndex: number | null = null;
  private lastUsedAt = new Map<number, number>();
  private watcher: fs.FSWatcher | null = null;
  private reloadTimer: NodeJS.Timeout | null = null;
  private suppressUntil = 0;

  constructor(private readonly authDir: string) {
    this.loadFromDisk();
    this.startWatching();
  }

  private startWatching() {
    if (!fs.existsSync(this.authDir)) return;
    try {
      this.watcher = fs.watch(this.authDir, { persistent: false }, (_event, fileName) => {
        if (fileName && !fileName.toLowerCase().endsWith(".json")) return;
        if (Date.now() < this.suppressUntil) return;
        if (this.reloadTimer) clearTimeout(this.reloadTimer);
        this.reloadTimer = setTimeout(() => {
          this.reloadTimer = null;
          this.loadFromDisk();
        }, 250);
      });
    } catch (err) {
      console.warn(`[auth-pool] fs.watch failed: ${(err as Error).message}`);
    }
  }

  stopWatching() {
    if (this.reloadTimer) {
      clearTimeout(this.reloadTimer);
      this.reloadTimer = null;
    }
    this.watcher?.close();
    this.watcher = null;
  }

  loadFromDisk() {
    const previous = new Map(this.accounts.map((a) => [a.index, a]));
    const next: AuthAccount[] = [];
    const seen = new Set<number>();

    if (!fs.existsSync(this.authDir)) {
      console.warn(`[auth-pool] auth dir does not exist: ${this.authDir}`);
      this.accounts = [];
      this.activeIndex = null;
      return;
    }

    const files = fs
      .readdirSync(this.authDir)
      .filter((fileName) => fileName.toLowerCase().endsWith(".json"));

    for (const fileName of files) {
      const fileNumber = extractFileNumber(fileName);
      if (fileNumber === null) {
        console.warn(`[auth-pool] skip ${fileName}: filename has no numeric id`);
        continue;
      }
      if (seen.has(fileNumber)) {
        console.warn(`[auth-pool] skip ${fileName}: duplicate id ${fileNumber}`);
        continue;
      }

      const filePath = path.join(this.authDir, fileName);
      let data: AuthFile;
      try {
        data = JSON.parse(fs.readFileSync(filePath, "utf8")) as AuthFile;
      } catch (err) {
        console.warn(`[auth-pool] skip ${fileName}: ${(err as Error).message}`);
        continue;
      }

      const prior = previous.get(fileNumber);
      const sameAccount =
        prior !== undefined && prior.data.tokens?.access_token === data.tokens?.access_token;
      next.push({
        index: fileNumber,
        filePath,
        data,
        email: this.getEmail(data),
        plan: this.getPlan(data),
        isActive: false,
        rateLimits: sameAccount ? (prior?.rateLimits ?? null) : null,
        limitedAt: sameAccount ? (prior?.limitedAt ?? null) : null
      });
      seen.add(fileNumber);
    }

    next.sort((a, b) => a.index - b.index);
    this.accounts = next;

    for (const idx of [...this.lastUsedAt.keys()]) {
      if (!seen.has(idx)) this.lastUsedAt.delete(idx);
    }

    if (this.activeIndex === null || !seen.has(this.activeIndex)) {
      this.activeIndex = next[0]?.index ?? null;
    }
    this.markActive();

    console.log(`[auth-pool] loaded ${this.accounts.length} account(s): [${this.accounts.map((a) => a.index).join(", ")}]`);
  }

  reload() {
    this.loadFromDisk();
    return this.listPublic();
  }

  getByIndex(index: number): AuthAccount | null {
    return this.accounts.find((a) => a.index === index) ?? null;
  }

  getCurrent(): AuthAccount | null {
    if (this.activeIndex === null) return null;
    return this.getByIndex(this.activeIndex);
  }

  listInternal(): AuthAccount[] {
    return this.accounts.map((account) => ({
      ...account,
      isActive: account.index === this.activeIndex
    }));
  }

  listPublic(): PublicAuthAccount[] {
    return this.listInternal().map((account) => ({
      index: account.index,
      fileName: path.basename(account.filePath),
      email: account.email,
      plan: account.plan,
      isActive: account.isActive,
      rateLimits: account.rateLimits,
      limitedAt: account.limitedAt
    }));
  }

  status() {
    const account = this.getCurrent();
    if (!account?.data.tokens?.access_token) {
      return { authenticated: false };
    }

    const exp = decodeJwtExp(account.data.tokens.access_token);
    const expired = exp !== null && exp * 1000 <= Date.now();

    return {
      authenticated: !expired,
      activeIndex: account.index,
      email: account.email,
      plan: account.plan,
      accountId: account.data.tokens.account_id ?? null,
      lastRefresh: account.data.last_refresh ?? null,
      tokenExpiresAt: exp !== null ? new Date(exp * 1000).toISOString() : null
    };
  }

  setRateLimits(index: number, rateLimits: unknown, limitedAt: number | null = null) {
    const account = this.getByIndex(index);
    if (!account) return;
    account.rateLimits = rateLimits;
    account.limitedAt = limitedAt;
  }

  applyTokens(index: number, updated: AuthFile) {
    const account = this.getByIndex(index);
    if (!account) return;
    account.data = updated;
    account.email = this.getEmail(updated);
    account.plan = this.getPlan(updated);
  }

  suppressWatch(durationMs = 1000) {
    this.suppressUntil = Date.now() + durationMs;
  }

  rotate() {
    if (this.accounts.length === 0) return null;
    if (this.accounts.length === 1) return this.getCurrent();

    const sorted = [...this.accounts];
    const currentPos = sorted.findIndex((a) => a.index === this.activeIndex);
    const nextPos = currentPos < 0 ? 0 : (currentPos + 1) % sorted.length;
    this.activeIndex = sorted[nextPos]!.index;
    this.markActive();
    return this.getCurrent();
  }

  selectForRequest(mode: "balanced" | "sequential"): AuthAccount | null {
    const usable = this.accounts.filter((account) => Boolean(account.data?.tokens?.access_token));
    if (usable.length === 0) return null;

    const notLimited = usable.filter((account) => !this.isLimited(account));
    const pool = notLimited.length > 0 ? notLimited : usable;

    let chosen: AuthAccount | null = null;

    if (mode === "balanced") {
      const sorted = [...pool].sort((a, b) => {
        const usedDiff = this.primaryUsedPercent(a) - this.primaryUsedPercent(b);
        if (Math.abs(usedDiff) > 0.001) return usedDiff;
        const lastA = this.lastUsedAt.get(a.index) ?? 0;
        const lastB = this.lastUsedAt.get(b.index) ?? 0;
        if (lastA !== lastB) return lastA - lastB;
        return a.index - b.index;
      });
      chosen = sorted[0] ?? null;
    } else {
      const sortedPool = [...pool].sort((a, b) => a.index - b.index);
      const current = this.activeIndex !== null ? this.getByIndex(this.activeIndex) : null;
      if (current && pool.includes(current)) {
        chosen = current;
      } else {
        chosen = sortedPool.find((a) => this.activeIndex === null || a.index >= this.activeIndex) ?? sortedPool[0] ?? null;
      }
    }

    if (!chosen) return null;
    this.activeIndex = chosen.index;
    this.lastUsedAt.set(chosen.index, Date.now());
    this.markActive();
    return chosen;
  }

  private markActive() {
    for (const account of this.accounts) {
      account.isActive = account.index === this.activeIndex;
    }
  }

  private primaryUsedPercent(account: AuthAccount): number {
    const rl = account.rateLimits as
      | {
          rate_limit?: { primary_window?: { used_percent?: number } };
          rate_limits?: { primary?: { used_percent?: number } };
        }
      | null
      | undefined;
    const fromCodex = rl?.rate_limit?.primary_window?.used_percent;
    const fromCustom = rl?.rate_limits?.primary?.used_percent;
    const value = Number(fromCodex ?? fromCustom ?? 0);
    return Number.isFinite(value) ? value : 0;
  }

  private isLimited(account: AuthAccount): boolean {
    if (account.limitedAt) return true;
    const rl = account.rateLimits as
      | {
          rate_limit?: { limit_reached?: boolean };
          rate_limits?: { limit_reached?: boolean };
        }
      | null
      | undefined;
    if (rl?.rate_limit?.limit_reached === true) return true;
    if (rl?.rate_limits?.limit_reached === true) return true;
    return this.primaryUsedPercent(account) >= 100;
  }

  private getEmail(auth: AuthFile) {
    const idPayload = decodeJwtPayload(auth.tokens?.id_token);
    const accessPayload = decodeJwtPayload(auth.tokens?.access_token);
    const profile = accessPayload["https://api.openai.com/profile"];

    if (typeof idPayload.email === "string") return idPayload.email;
    if (profile && typeof profile === "object" && "email" in profile) {
      const email = (profile as { email?: unknown }).email;
      if (typeof email === "string") return email;
    }
    return "Unknown";
  }

  private getPlan(auth: AuthFile) {
    const payload = decodeJwtPayload(auth.tokens?.access_token);
    const authInfo = payload["https://api.openai.com/auth"];

    if (authInfo && typeof authInfo === "object" && "chatgpt_plan_type" in authInfo) {
      const plan = (authInfo as { chatgpt_plan_type?: unknown }).chatgpt_plan_type;
      if (typeof plan === "string") return plan;
    }
    return "free";
  }

  addAccount(data: AuthFile): PublicAuthAccount {
    const existingIndices = this.accounts.map((a) => a.index);
    let nextIndex = 1;
    while (existingIndices.includes(nextIndex)) {
      nextIndex++;
    }

    const fileName = `auth${nextIndex}.json`;
    const filePath = path.join(this.authDir, fileName);

    this.suppressWatch(1500);
    fs.mkdirSync(this.authDir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + "\n", "utf8");

    this.loadFromDisk();

    const added = this.getByIndex(nextIndex);
    if (!added) {
      throw new Error("Failed to load newly added account from disk");
    }

    return {
      index: added.index,
      fileName,
      email: added.email,
      plan: added.plan,
      isActive: added.isActive,
      rateLimits: added.rateLimits,
      limitedAt: added.limitedAt
    };
  }
}

function decodeJwtPayload(token?: string): Record<string, unknown> {
  if (!token) return {};
  try {
    const payload = token.split(".")[1];
    if (!payload) return {};
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function decodeJwtExp(token?: string): number | null {
  const payload = decodeJwtPayload(token);
  const exp = Number(payload.exp);
  return Number.isFinite(exp) ? exp : null;
}
