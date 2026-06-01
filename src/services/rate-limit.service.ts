import { AccountPoolService } from "./account-pool.service.js";
import type { AuthAccount } from "../types/auth.js";

const API_BASE = "https://chatgpt.com";
const CLIENT_VERSION = "0.135.0";
const USAGE_CACHE_TTL_MS = 15_000;

export class RateLimitService {
  private fetchedAtByAccount = new Map<number, number>();

  constructor(private readonly accountPool: AccountPoolService) {}

  latest() {
    return this.accountPool.getCurrent()?.rateLimits ?? null;
  }

  async refreshCurrent(force = false) {
    const account = this.accountPool.getCurrent();
    return this.refreshAccount(account, force);
  }

  async refreshAll(force = false) {
    const accounts = this.accountPool.listInternal();
    await Promise.all(accounts.map((account) => this.refreshAccount(account, force).catch(() => account.rateLimits)));
    return this.accountPool.listPublic();
  }

  private async refreshAccount(account: AuthAccount | null, force = false) {
    const auth = account?.data;
    const accessToken = auth?.tokens?.access_token;

    if (!account || !accessToken) {
      return null;
    }

    const fetchedAt = this.fetchedAtByAccount.get(account.index) ?? 0;
    if (!force && account.rateLimits && Date.now() - fetchedAt < USAGE_CACHE_TTL_MS) {
      return account.rateLimits;
    }

    const headers: Record<string, string> = {
      authorization: `Bearer ${accessToken}`,
      "chatgpt-account-id": auth.tokens?.account_id ?? "",
      "user-agent": `codex-tui/${CLIENT_VERSION} (Mac OS 26.3.1; arm64)`,
      accept: "application/json"
    };

    const response = await fetch(`${API_BASE}/backend-api/wham/usage`, { headers });
    const text = await response.text();
    console.log(`[USAGE] account=${account.index} status=${response.status} bytes=${text.length}`);

    if (!response.ok) {
      return account.rateLimits;
    }

    const payload = JSON.parse(text) as {
      plan_type?: string;
      rate_limit?: {
        limit_reached?: boolean;
        primary_window?: { used_percent?: number };
        secondary_window?: { used_percent?: number };
      };
    };
    const primaryUsed = payload.rate_limit?.primary_window?.used_percent ?? 0;
    const weeklyUsed = payload.rate_limit?.secondary_window?.used_percent ?? 0;
    const limitReached = payload.rate_limit?.limit_reached === true || primaryUsed >= 100 || weeklyUsed >= 100;

    this.accountPool.setRateLimits(account.index, payload, limitReached ? Date.now() : null);
    this.fetchedAtByAccount.set(account.index, Date.now());
    return payload;
  }

  dashboard() {
    return {
      active: this.accountPool.getCurrent()?.index ?? null,
      accounts: this.accountPool.listPublic()
    };
  }

  fallback() {
    return {
      rate_limit: {
        allowed: true,
        limit_reached: false,
        primary_window: { used_percent: 0 }
      },
      plan_type: "free",
      _fallback: true
    };
  }
}
