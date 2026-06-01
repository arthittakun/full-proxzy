const $ = (id) => document.getElementById(id);

const state = {
  accounts: [],
  models: [],
  usage: null,
  rateLimits: null
};

document.addEventListener("DOMContentLoaded", () => {
  $("refreshButton").addEventListener("click", () => refreshAll(true));
  refreshAll(false);
});

async function getJson(path) {
  const response = await fetch(path, {
    cache: "no-store",
    credentials: "same-origin",
    headers: { accept: "application/json" }
  });
  if (response.status === 401) {
    window.redirectToLogin?.();
    throw new Error(`${path} returned ${response.status}`);
  }
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}`);
  }
  return response.json();
}

async function refreshAll(forceRefresh) {
  const refreshButton = $("refreshButton");
  refreshButton.disabled = true;

  await Promise.allSettled([
    loadHealth(),
    loadAccounts(forceRefresh),
    loadModels(),
    loadRateLimits(forceRefresh),
    loadUsage()
  ]);

  renderSummary();
  refreshButton.disabled = false;
}

async function loadHealth() {
  const el = $("healthStatus");
  try {
    const health = await getJson("/health");
    el.textContent = health.ok ? "Online" : "Degraded";
    el.className = `status-pill ${health.ok ? "ok" : "warn"}`;
  } catch {
    el.textContent = "Offline";
    el.className = "status-pill bad";
  }
}

async function loadAccounts(forceRefresh) {
  try {
    state.accounts = await getJson(`/api/auth/accounts${forceRefresh ? "?refresh=1" : ""}`);
    $("accountState").textContent = `${state.accounts.length} loaded`;
    $("accountState").className = `mini-state ${state.accounts.length ? "ok" : "warn"}`;
  } catch {
    state.accounts = [];
    $("accountState").textContent = "Unavailable";
    $("accountState").className = "mini-state bad";
  }
  renderAccounts();
}

async function loadModels() {
  try {
    const data = await getJson("/api/codex/models");
    state.models = Array.isArray(data.models) ? data.models : [];
  } catch {
    state.models = [];
  }
  renderModels();
}

async function loadRateLimits(forceRefresh) {
  try {
    state.rateLimits = await getJson(`/api/codex/rate-limits${forceRefresh ? "?refresh=1" : ""}`);
    const active = state.accounts.find((account) => account.isActive);
    if (active) active.rateLimits = state.rateLimits;
  } catch {
    state.rateLimits = null;
  }
  renderRateLimit();
  renderAccounts();
}

async function loadUsage() {
  try {
    state.usage = await getJson("/api/usage/dashboard");
    $("usageState").textContent = "Updated";
    $("usageState").className = "mini-state ok";
  } catch {
    state.usage = null;
    $("usageState").textContent = "Unavailable";
    $("usageState").className = "mini-state bad";
  }
  renderUsage();
}

function sumTokenBreakdown(usage) {
  if (!usage) return 0;
  return (
    (usage.input_tokens ?? 0) +
    (usage.output_tokens ?? 0) +
    (usage.cached_input_tokens ?? 0) +
    (usage.reasoning_output_tokens ?? 0)
  );
}

function renderSummary() {
  const actives = state.accounts.filter((account) => account.isActive);
  const active = actives[0];
  const totalTokens = sumTokenBreakdown(state.usage?.totals);
  const requests = state.usage?.totals?.requests ?? 0;
  const poolRate = averagePoolRate();

  $("accountCount").textContent = formatNumber(state.accounts.length);
  $("activeAccount").textContent =
    actives.length > 1
      ? `Sharing across ${actives.length} accounts`
      : active
        ? active.email
        : "No active account";
  $("poolUsage").textContent = `${Math.round(poolRate.primary)}%`;
  $("poolReset").textContent = poolRate.count
    ? `Avg reset ${formatSeconds(poolRate.primaryResetSeconds)} · ${poolRate.count} ${poolRate.count === 1 ? "account" : "accounts"}`
    : "Reset unknown";
  $("weeklyUsage").textContent = `${Math.round(poolRate.weekly)}%`;
  $("weeklyReset").textContent = poolRate.weeklyCount
    ? `Avg reset ${formatSeconds(poolRate.weeklyResetSeconds)} · ${poolRate.weeklyCount} ${poolRate.weeklyCount === 1 ? "account" : "accounts"}`
    : "No weekly window";
  $("totalTokens").textContent = formatCompact(totalTokens);
  $("requestCount").textContent = `${formatNumber(requests)} requests`;
  const byModel = state.usage?.by_model ?? {};
  const topModel = Object.entries(byModel).sort(
    (a, b) => (b[1]?.requests ?? 0) - (a[1]?.requests ?? 0)
  )[0];
  $("modelCount").textContent = formatNumber(state.models.length);
  $("defaultModel").textContent = topModel
    ? `${topModel[0]} · ${formatNumber(topModel[1].requests ?? 0)} req`
    : "No requests yet";
}

function renderAccounts() {
  const list = $("accountList");
  list.innerHTML = "";

  if (!state.accounts.length) {
    list.append(emptyRow("No auth accounts loaded"));
    return;
  }

  for (const account of state.accounts) {
    const rate = readRateLimit(account.rateLimits);
    const row = document.createElement("div");
    row.className = "account-row";

    const identity = document.createElement("div");
    identity.className = "identity";
    identity.innerHTML = `<strong></strong><span></span>`;
    identity.querySelector("strong").textContent = account.email || "Unknown";
    identity.querySelector("span").textContent = `Account ${account.index} · ${(account.plan || "free").toUpperCase()}`;

    const badge = document.createElement("span");
    badge.className = `badge ${account.isActive ? "active" : ""}`;
    badge.textContent = account.isActive ? "Active" : "Standby";

    const barGroup = document.createElement("div");
    barGroup.className = "bar-group";
    barGroup.innerHTML = `
      <div class="bar-label"><span>Primary · ${rate.primaryResetText}</span><strong>${Math.round(rate.primaryUsedPercent)}%</strong></div>
      <div class="bar"><div class="primary-fill"></div></div>
      <div class="bar-label"><span>Weekly · ${rate.weeklyResetText}</span><strong>${Math.round(rate.weeklyUsedPercent)}%</strong></div>
      <div class="bar"><div class="weekly-fill"></div></div>
    `;
    const primaryFill = barGroup.querySelector(".primary-fill");
    primaryFill.style.width = `${clamp(rate.primaryUsedPercent, 0, 100)}%`;
    primaryFill.style.background = usageColor(rate.primaryUsedPercent);
    const weeklyFill = barGroup.querySelector(".weekly-fill");
    weeklyFill.style.width = `${clamp(rate.weeklyUsedPercent, 0, 100)}%`;
    weeklyFill.style.background = usageColor(rate.weeklyUsedPercent);

    row.append(identity, badge, barGroup);
    list.append(row);
  }
}

function renderModels() {
  const list = $("modelList");
  list.innerHTML = "";

  if (!state.models.length) {
    const empty = document.createElement("span");
    empty.className = "tag";
    empty.textContent = "No models";
    list.append(empty);
    return;
  }

  for (const model of state.models) {
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = model.slug || model.title || model.id || String(model);
    list.append(tag);
  }
}

function renderRateLimit() {
  const rate = readRateLimit(state.rateLimits);
  const fill = $("rateFill");
  fill.style.width = `${clamp(rate.primaryUsedPercent, 0, 100)}%`;
  fill.style.background = usageColor(rate.primaryUsedPercent);
  const weeklyFill = $("weeklyRateFill");
  weeklyFill.style.width = `${clamp(rate.weeklyUsedPercent, 0, 100)}%`;
  weeklyFill.style.background = usageColor(rate.weeklyUsedPercent);
  $("ratePlan").textContent = `Plan ${rate.plan}`;
  $("ratePrimaryLabel").textContent = `${Math.round(rate.primaryUsedPercent)}%`;
  $("rateWeeklyLabel").textContent = `${Math.round(rate.weeklyUsedPercent)}%`;
  $("rateStatus").textContent = rate.limitReached ? "Limit reached" : `${Math.round(rate.primaryUsedPercent)}% primary`;
}

function renderUsage() {
  const totals = state.usage?.totals ?? {};
  $("inputTokens").textContent = formatCompact(totals.input_tokens ?? 0);
  $("outputTokens").textContent = formatCompact(totals.output_tokens ?? 0);
  $("cachedTokens").textContent = formatCompact(totals.cached_input_tokens ?? 0);
  $("reasoningTokens").textContent = formatCompact(totals.reasoning_output_tokens ?? 0);

  const body = $("endpointUsage");
  body.innerHTML = "";
  const endpointEntries = Object.entries(state.usage?.by_endpoint ?? {});

  if (!endpointEntries.length) {
    const row = document.createElement("tr");
    row.innerHTML = '<td colspan="3">No usage data</td>';
    body.append(row);
    return;
  }

  for (const [endpoint, usage] of endpointEntries) {
    const row = document.createElement("tr");
    row.innerHTML = "<td></td><td></td><td></td>";
    row.children[0].textContent = endpoint;
    row.children[1].textContent = formatNumber(usage.requests ?? 0);
    row.children[2].textContent = formatCompact(sumTokenBreakdown(usage));
    body.append(row);
  }
}

function readRateLimit(payload) {
  const primary = payload?.rate_limits?.primary ?? payload?.rate_limit?.primary_window ?? null;
  const weekly = payload?.rate_limits?.secondary ?? payload?.rate_limit?.secondary_window ?? null;
  const primaryUsedPercent = Number(primary?.used_percent ?? 0);
  const weeklyUsedPercent = Number(weekly?.used_percent ?? 0);
  const primaryResetSeconds = Number(primary?.reset_after_seconds ?? 0);
  const weeklyResetSeconds = Number(weekly?.reset_after_seconds ?? 0);
  const limitReached = Boolean(payload?.rate_limits?.limit_reached ?? payload?.rate_limit?.limit_reached ?? false);

  return {
    primaryUsedPercent: Number.isFinite(primaryUsedPercent) ? primaryUsedPercent : 0,
    weeklyUsedPercent: Number.isFinite(weeklyUsedPercent) ? weeklyUsedPercent : 0,
    primaryResetSeconds: Number.isFinite(primaryResetSeconds) ? primaryResetSeconds : 0,
    weeklyResetSeconds: Number.isFinite(weeklyResetSeconds) ? weeklyResetSeconds : 0,
    hasPrimary: Boolean(primary),
    hasWeekly: Boolean(weekly),
    primaryResetText: primaryResetSeconds > 0 ? `Reset ${formatSeconds(primaryResetSeconds)}` : "Reset unknown",
    weeklyResetText: weeklyResetSeconds > 0 ? `Reset ${formatSeconds(weeklyResetSeconds)}` : "Reset unknown",
    plan: payload?.plan_type ?? "unknown",
    limitReached
  };
}

function averagePoolRate() {
  const rates = state.accounts
    .map((account) => readRateLimit(account.rateLimits))
    .filter((rate) => rate.hasPrimary || rate.hasWeekly);

  if (!rates.length) {
    return { primary: 0, weekly: 0, primaryResetSeconds: 0, weeklyResetSeconds: 0, count: 0, weeklyCount: 0 };
  }

  const primaryRates = rates.filter((rate) => rate.hasPrimary);
  const weeklyRates = rates.filter((rate) => rate.hasWeekly && rate.plan !== "free");
  const avg = (list, key) => (list.length ? list.reduce((sum, item) => sum + item[key], 0) / list.length : 0);

  return {
    primary: avg(primaryRates, "primaryUsedPercent"),
    weekly: avg(weeklyRates, "weeklyUsedPercent"),
    primaryResetSeconds: avg(primaryRates, "primaryResetSeconds"),
    weeklyResetSeconds: avg(weeklyRates, "weeklyResetSeconds"),
    count: primaryRates.length,
    weeklyCount: weeklyRates.length
  };
}

function emptyRow(text) {
  const row = document.createElement("div");
  row.className = "empty-row";
  row.textContent = text;
  return row;
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-US").format(Number(value) || 0);
}

function formatCompact(value) {
  const number = Number(value) || 0;
  if (number < 10000) return formatNumber(number);
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(number);
}

function formatSeconds(seconds) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function clamp(value, min, max) {
  return Math.min(Math.max(Number(value) || 0, min), max);
}

function usageColor(percent) {
  if (percent >= 95) return "var(--red)";
  if (percent >= 75) return "var(--amber)";
  if (percent >= 40) return "var(--violet)";
  return "var(--green)";
}
