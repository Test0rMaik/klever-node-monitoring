/**
 * Klever Node Monitor – API Layer
 *
 * Handles all data fetching from node APIs and external services.
 * Every function returns a plain object (or null on failure) so the
 * caller never has to deal with raw Response objects.
 */

const KleverAPI = (() => {
  /* ── helpers ──────────────────────────────────────────── */

  async function fetchJSON(url, timeoutMs = 8000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function nodeURL(node, path) {
    const protocol = node.protocol || "http";
    const port = node.port || 8080;
    return `${protocol}://${node.host}:${port}${path}`;
  }

  /* precision-6 KLV values → human-readable */
  function fromPrecision(val) {
    if (val == null) return 0;
    return Number(val) / 1_000_000;
  }

  /* ── public fetchers ──────────────────────────────────── */

  /**
   * Fetch /node/status – core node metrics
   */
  async function fetchNodeStatus(node) {
    const json = await fetchJSON(nodeURL(node, "/node/status"));
    if (!json?.data?.metrics) return null;

    const m = json.data.metrics;

    /* peer type normalisation */
    const peerTypeRaw = (m.klv_peer_type || "unknown").replace(/"/g, "");
    const peerType = peerTypeRaw.charAt(0).toUpperCase() + peerTypeRaw.slice(1).toLowerCase();

    /* sync */
    const isSyncing = Number(m.klv_is_syncing) === 1;

    /* uptime from start_time (microseconds) */
    let uptime = "";
    if (m.klv_start_time) {
      const startMs = Number(m.klv_start_time) / 1000;
      const diff = Date.now() - startMs;
      if (diff > 0) {
        const s  = Math.floor(diff / 1000);
        const d  = Math.floor(s / 86400);
        const h  = Math.floor((s % 86400) / 3600);
        const mn = Math.floor((s % 3600) / 60);
        uptime = `${d}d ${h}h ${mn}m`;
      }
    }

    /* version */
    const appVersion = (m.klv_app_version || "").replace(/"/g, "").split("/")[0] || "--";

    /* slot state — API returns a string like "signed" or "not signed" */
    const slotRaw = String(m.klv_consensus_slot_state || "").replace(/"/g, "").toLowerCase();
    const slotState = slotRaw.includes("signed") && !slotRaw.includes("not") ? "Signed" : "Not Signed";

    return {
      peerType,
      isSyncing,
      syncStatus: isSyncing ? "Syncing" : "Synchronized",
      appVersion,
      uptime,
      slotState,
      epoch:           Number(m.klv_epoch_number          || 0),
      currentSlot:     Number(m.klv_current_slot          || 0),
      finalHeight:     Number(m.klv_highest_final_nonce   || 0),
      probableHeight:  Number(m.klv_probable_highest_nonce|| 0),
      slotsPerEpoch:   Number(m.klv_slots_per_epoch       || 0),
      slotDuration:    Number(m.klv_slot_duration          || 0),
      countLeader:     Number(m.klv_count_leader           || 0),
      countAccepted:   Number(m.klv_count_accepted_blocks  || 0),
      countConsensus:  Number(m.klv_count_consensus        || 0),
      countConsAccept: Number(m.klv_count_consensus_accepted_blocks || 0),
      connectedNodes:  Number(m.klv_connected_nodes        || 0),
      connectedPeers:  Number(m.klv_num_connected_peers    || 0),
      liveValidators:  Number(m.klv_live_validator_nodes   || 0),
      totalValidators: Number(m.klv_num_validators         || 0),
      txPoolLoad:      Number(m.klv_tx_pool_load           || 0),
      peakTps:         Number(m.klv_peak_tps               || 0),
      cpuLoad:         parseFloat(m.klv_cpu_load_percent   || 0),
      memLoad:         parseFloat(m.klv_mem_load_percent   || 0),
    };
  }

  /**
   * Fetch /validator/statistics – per-BLS performance
   */
  async function fetchValidatorStats(node) {
    if (!node.blsKey) return null;
    const json = await fetchJSON(nodeURL(node, "/validator/statistics"));
    if (!json?.data?.statistics) return null;

    const stats = json.data.statistics[node.blsKey];
    if (!stats) return null;

    return {
      rating:           parseFloat(stats.TempRating || 0),
      validatorSuccess: Number(stats.TotalNumValidatorSuccess          || 0),
      leaderSuccess:    Number(stats.TotalNumLeaderSuccess             || 0),
      leaderFailure:    Number(stats.TotalNumLeaderFailure             || 0),
      ignoredSigs:      Number(stats.TotalNumValidatorIgnoredSignatures|| 0),
    };
  }

  /**
   * Fetch /address/<wallet> – balance & rewards
   */
  async function fetchAccountBalance(node) {
    if (!node.wallet) return null;
    const json = await fetchJSON(nodeURL(node, `/address/${node.wallet}`));
    if (!json?.data?.account) return null;

    const acct = json.data.account;
    return {
      balance:  fromPrecision(acct.Balance),
      rewards:  fromPrecision(acct.Allowance),
    };
  }

  /**
   * Fetch validator details from mainnet API
   */
  async function fetchValidatorDetails(node) {
    if (!node.wallet || !node.isValidator) return null;
    const url = `${CONFIG.kleverMainnetAPI}/validator/${node.wallet}`;
    const json = await fetchJSON(url);
    if (!json?.data?.validator) return null;

    const v = json.data.validator;
    return {
      name:            v.name || node.name,
      maxDelegation:   fromPrecision(v.maxDelegation),
      totalStake:      fromPrecision(v.totalStake),
      totalRewards:    fromPrecision(v.totalRewards),
      accumulatedFees: fromPrecision(v.accumulatedFees),
    };
  }

  /**
   * Fetch network-wide validator breakdown (elected / eligible / jailed / waiting)
   */
  async function fetchValidatorBreakdown() {
    const url = `${CONFIG.kleverMainnetAPI}/validator/list?limit=100`;
    const json = await fetchJSON(url);
    if (!json?.data?.validators) return null;

    const counts = { elected: 0, eligible: 0, jailed: 0, waiting: 0, inactive: 0 };
    for (const v of json.data.validators) {
      const list = (v.list || "").toLowerCase();
      if (list in counts) counts[list]++;
      else counts.inactive++;
    }

    /* API only returns active validators; derive inactive from total */
    const totalRecords = json.pagination?.totalRecords || 0;
    const returned = json.data.validators.length;
    if (totalRecords > returned) {
      counts.inactive += totalRecords - returned;
    }

    return counts;
  }

  /**
   * Fetch KLV/USDT price – tries multiple sources to avoid CORS issues
   */
  async function fetchKLVPrice() {
    /* Source 1: CoinGecko (CORS-friendly) */
    const cg = await fetchJSON("https://api.coingecko.com/api/v3/simple/price?ids=klever&vs_currencies=usd");
    if (cg?.klever?.usd) return parseFloat(cg.klever.usd);

    /* Source 2: CoinCap (CORS-friendly) */
    const cc = await fetchJSON("https://api.coincap.io/v2/assets/klever");
    if (cc?.data?.priceUsd) return parseFloat(cc.data.priceUsd);

    return null;
  }

  /**
   * Aggregate: fetch everything for one node in parallel
   */
  async function fetchAllForNode(node) {
    const [status, stats, account, details] = await Promise.all([
      fetchNodeStatus(node),
      node.isValidator !== false ? fetchValidatorStats(node)   : null,
      fetchAccountBalance(node),
      node.isValidator !== false ? fetchValidatorDetails(node) : null,
    ]);

    return { status, stats, account, details };
  }

  /* ── public surface ───────────────────────────────────── */
  return {
    fetchNodeStatus,
    fetchValidatorStats,
    fetchAccountBalance,
    fetchValidatorDetails,
    fetchValidatorBreakdown,
    fetchKLVPrice,
    fetchAllForNode,
  };
})();
