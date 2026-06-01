const $ = (id) => document.getElementById(id);

const state = {
  settings: { accountMode: "balanced", serviceTier: "default" },
  accounts: []
};

let selectedFileContent = null;

document.addEventListener("DOMContentLoaded", () => {
  $("saveSettingsButton").addEventListener("click", saveSettings);
  $("reloadSettingsButton").addEventListener("click", () => loadAll(true));
  document.querySelectorAll('input[name="accountMode"]').forEach((input) => {
    input.addEventListener("change", () => {
      state.settings.accountMode = input.value;
      renderMode();
    });
  });
  document.querySelectorAll('input[name="serviceTier"]').forEach((input) => {
    input.addEventListener("change", () => {
      state.settings.serviceTier = input.value;
      renderServiceTier();
    });
  });
  
  // File select button — trigger hidden file input via addEventListener (CSP-safe)
  $("selectFileButton").addEventListener("click", () => {
    $("authFileInput").click();
  });

  // File upload logic
  $("authFileInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) {
      $("selectedFileName").textContent = "ยังไม่ได้เลือกไฟล์";
      $("selectedFileName").classList.remove("selected");
      $("uploadAuthButton").disabled = true;
      selectedFileContent = null;
      return;
    }
    $("selectedFileName").textContent = `📄 ${file.name}`;
    
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const parsed = JSON.parse(evt.target.result);
        if (!parsed.tokens || !parsed.tokens.access_token) {
          throw new Error("ไฟล์ JSON ไม่มี tokens.access_token");
        }
        selectedFileContent = parsed;
        $("selectedFileName").classList.add("selected");
        $("uploadAuthButton").disabled = false;
        showUploadMsg("ไฟล์ถูกต้องและพร้อมอัปโหลด", "ok");
      } catch (err) {
        showUploadMsg(`ข้อผิดพลาด: ${err.message}`, "bad");
        selectedFileContent = null;
        $("selectedFileName").classList.remove("selected");
        $("uploadAuthButton").disabled = true;
      }
    };
    reader.readAsText(file);
  });

  $("uploadAuthButton").addEventListener("click", async () => {
    if (!selectedFileContent) return;
    const button = $("uploadAuthButton");
    button.disabled = true;
    showUploadMsg("กำลังอัปโหลด...", "warn");
    
    try {
      const response = await fetch("/api/auth/upload", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "accept": "application/json"
        },
        body: JSON.stringify(selectedFileContent)
      });
      
      const resData = await response.json();
      if (!response.ok) {
        throw new Error(resData.error?.message || "อัปโหลดล้มเหลว");
      }
      
      showUploadMsg(`อัปโหลดสำเร็จ! บัญชีใหม่ถูกจัดให้อยู่ในลำดับที่ auth${resData.account.index}.json`, "ok");
      $("authFileInput").value = "";
      $("selectedFileName").textContent = "ยังไม่ได้เลือกไฟล์";
      $("selectedFileName").classList.remove("selected");
      selectedFileContent = null;
      loadAccounts(false); // Reload accounts list
    } catch (err) {
      showUploadMsg(`อัปโหลดล้มเหลว: ${err.message}`, "bad");
      button.disabled = false;
    }
  });

  loadAll(false);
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
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

async function putJson(path, body) {
  const response = await fetch(path, {
    method: "PUT",
    cache: "no-store",
    credentials: "same-origin",
    headers: {
      accept: "application/json",
      "content-type": "application/json"
    },
    body: JSON.stringify(body)
  });
  if (response.status === 401) {
    window.redirectToLogin?.();
    throw new Error(`${path} returned ${response.status}`);
  }
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

async function loadAll(forceRefresh) {
  setStatus("Loading", "warn");
  await Promise.allSettled([loadSettings(), loadAccounts(forceRefresh)]);
  setStatus("Ready", "ok");
}

async function loadSettings() {
  try {
    state.settings = await getJson("/api/settings");
    $("modeState").textContent = "Loaded";
    $("modeState").className = "mini-state ok";
    $("tierState").textContent = "Loaded";
    $("tierState").className = "mini-state ok";
  } catch {
    $("modeState").textContent = "Unavailable";
    $("modeState").className = "mini-state bad";
    $("tierState").textContent = "Unavailable";
    $("tierState").className = "mini-state bad";
  }
  renderMode();
  renderServiceTier();
}

async function loadAccounts(forceRefresh) {
  try {
    state.accounts = await getJson(`/api/auth/accounts${forceRefresh ? "?refresh=1" : ""}`);
    $("accountState").textContent = `${state.accounts.length} users`;
    $("accountState").className = `mini-state ${state.accounts.length ? "ok" : "warn"}`;
  } catch {
    state.accounts = [];
    $("accountState").textContent = "Unavailable";
    $("accountState").className = "mini-state bad";
  }
  renderAccounts();
}

async function saveSettings() {
  const button = $("saveSettingsButton");
  button.disabled = true;
  $("modeState").textContent = "Saving";
  $("modeState").className = "mini-state warn";
  $("tierState").textContent = "Saving";
  $("tierState").className = "mini-state warn";

  try {
    state.settings = await putJson("/api/settings", state.settings);
    $("modeState").textContent = "Saved";
    $("modeState").className = "mini-state ok";
    $("tierState").textContent = "Saved";
    $("tierState").className = "mini-state ok";
  } catch {
    $("modeState").textContent = "Save failed";
    $("modeState").className = "mini-state bad";
    $("tierState").textContent = "Save failed";
    $("tierState").className = "mini-state bad";
  } finally {
    button.disabled = false;
    renderMode();
    renderServiceTier();
  }
}

function renderMode() {
  const mode = state.settings?.accountMode === "sequential" ? "sequential" : "balanced";
  const input = document.querySelector(`input[name="accountMode"][value="${mode}"]`);
  if (input) input.checked = true;
}

function renderServiceTier() {
  const tier = state.settings?.serviceTier === "fast" ? "fast" : "default";
  const input = document.querySelector(`input[name="serviceTier"][value="${tier}"]`);
  if (input) input.checked = true;
}

function renderAccounts() {
  const list = $("settingsAccountList");
  list.innerHTML = "";

  if (!state.accounts.length) {
    list.append(emptyRow("No auth accounts loaded"));
    return;
  }

  for (const account of state.accounts) {
    const rate = readRateLimit(account.rateLimits);
    const row = document.createElement("div");
    row.className = "account-row";
    row.innerHTML = `
      <div class="identity"><strong></strong><span></span></div>
      <span class="badge ${account.isActive ? "active" : ""}"></span>
      <div class="bar-group">
        <div class="bar-label"><span>Primary · ${rate.primaryResetText}</span><strong>${Math.round(rate.primaryUsedPercent)}%</strong></div>
        <div class="bar"><div class="primary-fill"></div></div>
        <div class="bar-label"><span>Weekly · ${rate.weeklyResetText}</span><strong>${Math.round(rate.weeklyUsedPercent)}%</strong></div>
        <div class="bar"><div class="weekly-fill"></div></div>
      </div>
    `;

    row.querySelector(".identity strong").textContent = account.email || "Unknown";
    row.querySelector(".identity span").textContent = `Account ${account.index} · ${(account.plan || "free").toUpperCase()}`;
    row.querySelector(".badge").textContent = account.isActive ? "Active" : "Standby";

    const primaryFill = row.querySelector(".primary-fill");
    primaryFill.style.width = `${clamp(rate.primaryUsedPercent, 0, 100)}%`;
    primaryFill.style.background = usageColor(rate.primaryUsedPercent);
    const weeklyFill = row.querySelector(".weekly-fill");
    weeklyFill.style.width = `${clamp(rate.weeklyUsedPercent, 0, 100)}%`;
    weeklyFill.style.background = usageColor(rate.weeklyUsedPercent);

    list.append(row);
  }
}

function readRateLimit(payload) {
  const primary = payload?.rate_limits?.primary ?? payload?.rate_limit?.primary_window ?? null;
  const weekly = payload?.rate_limits?.secondary ?? payload?.rate_limit?.secondary_window ?? null;
  const primaryUsedPercent = Number(primary?.used_percent ?? 0);
  const weeklyUsedPercent = Number(weekly?.used_percent ?? 0);
  const primaryResetSeconds = Number(primary?.reset_after_seconds ?? 0);
  const weeklyResetSeconds = Number(weekly?.reset_after_seconds ?? 0);

  return {
    primaryUsedPercent: Number.isFinite(primaryUsedPercent) ? primaryUsedPercent : 0,
    weeklyUsedPercent: Number.isFinite(weeklyUsedPercent) ? weeklyUsedPercent : 0,
    primaryResetText: primaryResetSeconds > 0 ? `Reset ${formatSeconds(primaryResetSeconds)}` : "Reset unknown",
    weeklyResetText: weeklyResetSeconds > 0 ? `Reset ${formatSeconds(weeklyResetSeconds)}` : "Reset unknown"
  };
}

function setStatus(text, stateName) {
  $("settingsStatus").textContent = text;
  $("settingsStatus").className = `status-pill ${stateName}`;
}

function emptyRow(text) {
  const row = document.createElement("div");
  row.className = "empty-row";
  row.textContent = text;
  return row;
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

function showUploadMsg(text, type) {
  const msg = $("uploadMessage");
  msg.textContent = text;
  msg.classList.remove("ok", "warn", "bad");
  msg.classList.add("visible", type);
}
