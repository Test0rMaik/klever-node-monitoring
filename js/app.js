/**
 * Klever Node Monitor – Main Application
 *
 * Orchestrates tabs, data refresh, and DOM updates.
 */

const App = (() => {
  let activeTab = 0;
  let refreshTimer = null;
  let priceTimer = null;
  let klvPrice = null;

  /* ── DOM refs ─────────────────────────────────────────── */
  const $tabBar      = document.getElementById("tabBar");
  const $main        = document.getElementById("mainContent");
  const $refreshBtn  = document.getElementById("refreshBtn");
  const $priceValue  = document.getElementById("klvPriceValue");
  const $connDot     = document.getElementById("connectionDot");
  const $lastUpdate  = document.getElementById("lastUpdate");
  const $loginOvl    = document.getElementById("loginOverlay");
  const $loginForm   = document.getElementById("loginForm");
  const $loginPw     = document.getElementById("loginPassword");
  const $loginErr    = document.getElementById("loginError");
  const $logoutBtn   = document.getElementById("logoutBtn");

  /* ── Auth helpers ─────────────────────────────────────── */
  const AUTH_SESSION_KEY = "klv_monitor_auth";

  async function sha256(text) {
    const data = new TextEncoder().encode(text);
    const buf  = await crypto.subtle.digest("SHA-256", data);
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  function isAuthEnabled() {
    return CONFIG.auth && CONFIG.auth.enabled && CONFIG.auth.passwordHash;
  }

  function isAuthenticated() {
    if (!isAuthEnabled()) return true;
    return sessionStorage.getItem(AUTH_SESSION_KEY) === CONFIG.auth.passwordHash;
  }

  function showDashboard() {
    $loginOvl.classList.add("hidden");
    if (isAuthEnabled()) $logoutBtn.style.display = "";
  }

  function showLogin() {
    $loginOvl.classList.remove("hidden");
    $logoutBtn.style.display = "none";
    $loginPw.value = "";
    $loginErr.textContent = "";
    setTimeout(() => $loginPw.focus(), 300);
  }

  function logout() {
    sessionStorage.removeItem(AUTH_SESSION_KEY);
    clearInterval(refreshTimer);
    clearInterval(priceTimer);
    showLogin();
  }

  async function handleLogin(e) {
    e.preventDefault();
    const pw   = $loginPw.value;
    const hash = await sha256(pw);

    if (hash === CONFIG.auth.passwordHash) {
      sessionStorage.setItem(AUTH_SESSION_KEY, hash);
      showDashboard();
      init();
    } else {
      $loginErr.textContent = "Invalid password";
      $loginPw.classList.add("shake");
      $loginPw.addEventListener("animationend", () => $loginPw.classList.remove("shake"), { once: true });
    }
  }

  /* panels cache: nodeIndex → DOM element */
  const panels = {};

  /* ── Format helpers ───────────────────────────────────── */
  function fmtNum(n, decimals = 0) {
    if (n == null || isNaN(n)) return "--";
    return Number(n).toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  function fmtKLV(n) {
    if (n == null || isNaN(n)) return "--";
    return fmtNum(n, 2) + " KLV";
  }

  function fmtUSD(n) {
    if (n == null || isNaN(n)) return "--";
    return "$" + fmtNum(n, 2);
  }

  /* ── Build tabs and panels ────────────────────────────── */
  function buildUI() {
    const tpl = document.getElementById("tplNodePanel");

    CONFIG.nodes.forEach((node, idx) => {
      /* Tab button */
      const tab = document.createElement("button");
      tab.className = "tab" + (idx === 0 ? " active" : "");
      tab.dataset.idx = idx;
      tab.innerHTML = `<span class="tab__dot"></span> ${escapeHtml(node.name)}`;
      tab.addEventListener("click", () => switchTab(idx));
      $tabBar.appendChild(tab);

      /* Panel */
      const clone = tpl.content.cloneNode(true);
      const panel = clone.querySelector("[data-panel]");
      panel.dataset.nodeIdx = idx;
      if (idx === 0) panel.classList.add("active");
      $main.appendChild(panel);
      panels[idx] = panel;
    });

    /* Initialise Lucide icons in the new DOM */
    lucide.createIcons();
  }

  function escapeHtml(str) {
    const d = document.createElement("div");
    d.textContent = str;
    return d.innerHTML;
  }

  /* ── Tab switching ────────────────────────────────────── */
  function switchTab(idx) {
    activeTab = idx;

    /* tabs */
    $tabBar.querySelectorAll(".tab").forEach((t) => {
      t.classList.toggle("active", Number(t.dataset.idx) === idx);
    });

    /* panels */
    Object.entries(panels).forEach(([i, p]) => {
      p.classList.toggle("active", Number(i) === idx);
    });

    /* Lazily create charts on first view */
    ChartManager.create(idx, panels[idx]);
  }

  /* ── Render data into a panel ─────────────────────────── */
  function renderNode(idx, data) {
    const panel = panels[idx];
    if (!panel) return;

    const set = (field, value) => {
      const el = panel.querySelector(`[data-field="${field}"]`);
      if (el) el.textContent = value ?? "--";
      return el;
    };

    const { status, stats, account, details } = data;

    /* Status banner */
    if (status) {
      const ptEl = set("peerType", status.peerType);
      if (ptEl) ptEl.setAttribute("data-status", status.peerType.toLowerCase());

      const syncEl = set("syncStatus", status.syncStatus);
      if (syncEl) syncEl.setAttribute("data-status", status.isSyncing ? "syncing" : "synced");

      set("appVersion", status.appVersion);
      set("uptime", status.uptime || "--");

      /* Tab dot colour */
      const dot = $tabBar.querySelector(`.tab[data-idx="${idx}"] .tab__dot`);
      if (dot) {
        dot.className = "tab__dot " + status.peerType.toLowerCase();
      }

      /* Validator performance */
      set("slotState", status.slotState);
      set("countLeader",  fmtNum(status.countLeader));
      set("countAccepted", fmtNum(status.countAccepted));

      /* Network */
      set("connectedNodes",  fmtNum(status.connectedNodes));
      set("connectedPeers",  fmtNum(status.connectedPeers));
      set("liveValidators",  fmtNum(status.liveValidators));
      set("totalValidators", fmtNum(status.totalValidators));
      set("txPoolLoad",      fmtNum(status.txPoolLoad));
      set("peakTps",         fmtNum(status.peakTps));

      /* Epoch & Slots */
      set("epoch",          fmtNum(status.epoch));
      set("currentSlot",    fmtNum(status.currentSlot));
      set("finalHeight",    fmtNum(status.finalHeight));
      set("probableHeight", fmtNum(status.probableHeight));
      set("slotsPerEpoch",  fmtNum(status.slotsPerEpoch));
      set("slotDuration",   status.slotDuration + "s");
    }

    /* Validator stats */
    if (stats) {
      set("rating",           stats.rating.toFixed(2) + "%");
      set("leaderSuccess",    fmtNum(stats.leaderSuccess));
      set("leaderFailure",    fmtNum(stats.leaderFailure));
      set("validatorSuccess", fmtNum(stats.validatorSuccess));
      set("ignoredSigs",      fmtNum(stats.ignoredSigs));
    }

    /* Account */
    if (account) {
      set("balance",  fmtKLV(account.balance));
      set("rewards",  fmtKLV(account.rewards));

      if (klvPrice) {
        set("balanceUsd", fmtUSD(account.balance * klvPrice));
        set("rewardsUsd", fmtUSD(account.rewards * klvPrice));
      }
    }

    /* Delegation / validator details */
    if (details) {
      set("totalStake",      fmtKLV(details.totalStake));
      set("maxDelegation",   fmtKLV(details.maxDelegation));
      set("totalRewards",    fmtKLV(details.totalRewards));
      set("accumulatedFees", fmtKLV(details.accumulatedFees));
    }

    /* Block production card – only visible when elected */
    const blockCard = panel.querySelector("[data-block-card]");
    if (blockCard) {
      const isElected = status && status.peerType.toLowerCase() === "elected";
      blockCard.style.display = isElected ? "" : "none";
    }

    /* Charts + gauges + slot strip */
    ChartManager.create(idx, panel);
    ChartManager.update(idx, data);
    ChartManager.updateSlotStrip(panel, idx);
    ChartManager.updateGauges(panel, data);
  }

  /* ── Refresh all nodes ────────────────────────────────── */
  async function refreshAll() {
    $refreshBtn.classList.add("spinning");

    const [breakdownResult, ...results] = await Promise.allSettled([
      KleverAPI.fetchValidatorBreakdown(),
      ...CONFIG.nodes.map((node) => KleverAPI.fetchAllForNode(node)),
    ]);

    const validatorBreakdown =
      breakdownResult.status === "fulfilled" ? breakdownResult.value : null;

    let anySuccess = false;

    results.forEach((res, idx) => {
      if (res.status === "fulfilled" && res.value) {
        res.value.validatorBreakdown = validatorBreakdown;
        renderNode(idx, res.value);
        if (res.value.status) anySuccess = true;
      }
    });

    /* Header status */
    $connDot.className = "status-dot " + (anySuccess ? "online" : "error");
    $lastUpdate.textContent = new Date().toLocaleTimeString();

    $refreshBtn.classList.remove("spinning");
  }

  /* ── Price refresh ────────────────────────────────────── */
  async function refreshPrice() {
    const price = await KleverAPI.fetchKLVPrice();
    if (price != null) {
      klvPrice = price;
      $priceValue.textContent = "$" + price.toFixed(4);
    }
  }

  /* ── Start ────────────────────────────────────────────── */
  let initialized = false;

  function init() {
    if (initialized) return;

    if (!CONFIG.nodes.length) {
      $main.innerHTML = `
        <div style="text-align:center;padding:80px 24px;color:var(--text-dim)">
          <h2 style="color:var(--text-bright);margin-bottom:12px">No nodes configured</h2>
          <p>Open <code>config.js</code> and add your node definitions to get started.</p>
        </div>`;
      initialized = true;
      return;
    }

    buildUI();
    initialized = true;

    /* Initial chart creation for first tab */
    ChartManager.create(0, panels[0]);

    /* Kick off data fetching */
    refreshPrice();
    refreshAll();

    /* Set up intervals */
    refreshTimer = setInterval(refreshAll, CONFIG.refreshIntervalSeconds * 1000);
    priceTimer   = setInterval(refreshPrice, CONFIG.priceRefreshIntervalSeconds * 1000);

    /* Manual refresh button */
    $refreshBtn.addEventListener("click", () => {
      refreshAll();
      refreshPrice();
    });

    /* Logout button */
    $logoutBtn.addEventListener("click", logout);
  }

  /* ── Boot ─────────────────────────────────────────────── */
  document.addEventListener("DOMContentLoaded", () => {
    lucide.createIcons();

    if (isAuthEnabled()) {
      $loginForm.addEventListener("submit", handleLogin);

      if (isAuthenticated()) {
        showDashboard();
        init();
      } else {
        showLogin();
      }
    } else {
      /* No auth – hide overlay immediately and boot */
      $loginOvl.classList.add("hidden");
      init();
    }
  });

  return { refreshAll, switchTab };
})();
