import fs from "node:fs/promises";
import { AccountPoolService, decodeJwtExp } from "./account-pool.service.js";
import type { AuthAccount, AuthFile } from "../types/auth.js";

const REFRESH_URL = "https://auth.openai.com/oauth/token";
const CODEX_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";
const SCOPES = "openid profile email offline_access api.connectors.read api.connectors.invoke";
const EXPIRY_THRESHOLD_MS = 60_000;

interface RefreshResponse {
  id_token?: string;
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

export class TokenRefreshService {
  private inflight = new Map<number, Promise<AuthAccount | null>>();

  constructor(private readonly accountPool: AccountPoolService) {}

  needsRefresh(account: AuthAccount | null): boolean {
    if (!account) return false;
    const exp = decodeJwtExp(account.data.tokens?.access_token);
    if (exp === null) return false;
    return exp * 1000 - Date.now() < EXPIRY_THRESHOLD_MS;
  }

  async ensureFresh(account: AuthAccount | null): Promise<AuthAccount | null> {
    if (!account) return null;
    if (!this.needsRefresh(account)) return account;
    const refreshed = await this.refreshAccount(account.index);
    return refreshed ?? account;
  }

  refreshAccount(index: number): Promise<AuthAccount | null> {
    const existing = this.inflight.get(index);
    if (existing) return existing;

    const promise = this.doRefresh(index).finally(() => {
      this.inflight.delete(index);
    });
    this.inflight.set(index, promise);
    return promise;
  }

  private async doRefresh(index: number): Promise<AuthAccount | null> {
    const account = this.accountPool.getByIndex(index);
    const refreshToken = account?.data.tokens?.refresh_token;
    if (!account || !refreshToken) {
      console.warn(`[token-refresh] account ${index}: no refresh token`);
      return null;
    }

    console.log(`[token-refresh] account ${index}: refreshing...`);

    const body = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: CODEX_CLIENT_ID,
      scope: SCOPES
    });

    let response: Response;
    try {
      response = await fetch(REFRESH_URL, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          accept: "application/json"
        },
        body: body.toString()
      });
    } catch (err) {
      console.error(`[token-refresh] account ${index}: network error: ${(err as Error).message}`);
      return null;
    }

    const text = await response.text();
    if (!response.ok) {
      console.error(`[token-refresh] account ${index}: status=${response.status} body=${text.slice(0, 500)}`);
      return null;
    }

    let parsed: RefreshResponse;
    try {
      parsed = JSON.parse(text) as RefreshResponse;
    } catch {
      console.error(`[token-refresh] account ${index}: response is not JSON`);
      return null;
    }

    if (!parsed.access_token) {
      console.error(`[token-refresh] account ${index}: response missing access_token`);
      return null;
    }

    const updated: AuthFile = {
      ...account.data,
      tokens: {
        ...account.data.tokens,
        id_token: parsed.id_token ?? account.data.tokens?.id_token,
        access_token: parsed.access_token,
        refresh_token: parsed.refresh_token ?? account.data.tokens?.refresh_token,
        account_id: account.data.tokens?.account_id ?? null
      },
      last_refresh: new Date().toISOString()
    };

    this.accountPool.suppressWatch(1500);
    try {
      await fs.writeFile(account.filePath, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
    } catch (err) {
      console.error(`[token-refresh] account ${index}: write failed: ${(err as Error).message}`);
      return null;
    }

    this.accountPool.applyTokens(index, updated);
    console.log(`[token-refresh] account ${index}: refreshed ok`);
    return this.accountPool.getByIndex(index);
  }

  async refreshAll(): Promise<number[]> {
    const accounts = this.accountPool.listInternal().filter((a) => this.needsRefresh(a));
    const results = await Promise.all(
      accounts.map((a) =>
        this.refreshAccount(a.index)
          .then((r) => (r ? a.index : null))
          .catch(() => null)
      )
    );
    return results.filter((v): v is number => v !== null);
  }

  async refreshCurrent() {
    const current = this.accountPool.getCurrent();
    if (!current) return { success: false, reason: "No active account" };
    const refreshed = await this.refreshAccount(current.index);
    if (refreshed) {
      return {
        success: true,
        index: refreshed.index,
        lastRefresh: refreshed.data.last_refresh ?? null
      };
    }
    return { success: false, reason: "Refresh failed" };
  }
}
