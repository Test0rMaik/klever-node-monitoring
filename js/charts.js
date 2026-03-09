/**
 * Klever Node Monitor – Chart Manager
 *
 * Creates and updates Chart.js charts for each node panel.
 * Each node gets its own set of chart instances stored by node index.
 */

const ChartManager = (() => {
  const MAX_POINTS = () => CONFIG.chartHistoryPoints || 60;

  /* store: nodeIndex → { cpuMem, validators, peers } */
  const charts = {};

  /* history buffers: nodeIndex → { cpuHistory, memHistory, … } */
  const history = {};

  /* ── Chart.js global defaults ─────────────────────────── */
  function applyDefaults() {
    Chart.defaults.color = "#6b7590";
    Chart.defaults.borderColor = "#1e2536";
    Chart.defaults.font.family = "'Inter', 'Segoe UI', system-ui, sans-serif";
    Chart.defaults.font.size = 11;
    Chart.defaults.plugins.legend.labels.boxWidth = 10;
    Chart.defaults.plugins.legend.labels.padding = 14;
    Chart.defaults.animation.duration = 400;
    Chart.defaults.responsive = true;
    Chart.defaults.maintainAspectRatio = false;
  }

  /* ── Time label helper ────────────────────────────────── */
  function timeLabel() {
    const d = new Date();
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  /* ── Ensure history buffer exists ─────────────────────── */
  function ensureHistory(idx) {
    if (!history[idx]) {
      history[idx] = {
        labels: [],
        cpu: [],
        mem: [],
        slots: [],       /* boolean: true = produced, false = empty */
        peers: [],
        /* previous cumulative value for delta calculation */
        _prevProposed: null,
      };
    }
    return history[idx];
  }

  /* ── Push value into rolling array ────────────────────── */
  function pushRolling(arr, val) {
    arr.push(val);
    if (arr.length > MAX_POINTS()) arr.shift();
  }

  /* ── Create charts for a node panel ───────────────────── */
  function create(nodeIndex, panel) {
    if (charts[nodeIndex]) return; // already created

    const getCanvas = (name) => panel.querySelector(`[data-chart="${name}"]`);

    /* --- CPU / Memory line chart --- */
    const cpuMemCtx = getCanvas("cpuMem");
    const cpuMemChart = new Chart(cpuMemCtx, {
      type: "line",
      data: {
        labels: [],
        datasets: [
          {
            label: "CPU %",
            data: [],
            borderColor: "#6c5ce7",
            backgroundColor: "#6c5ce720",
            fill: true,
            tension: .35,
            pointRadius: 0,
            borderWidth: 2,
          },
          {
            label: "MEM %",
            data: [],
            borderColor: "#0abde3",
            backgroundColor: "#0abde320",
            fill: true,
            tension: .35,
            pointRadius: 0,
            borderWidth: 2,
          },
        ],
      },
      options: {
        scales: {
          x: { display: false },
          y: { min: 0, max: 100, ticks: { callback: (v) => v + "%" } },
        },
        plugins: {
          legend: { position: "top" },
        },
      },
    });

    /* --- Network validators doughnut --- */
    const validatorsCtx = getCanvas("validators");
    const validatorsChart = new Chart(validatorsCtx, {
      type: "doughnut",
      data: {
        labels: ["Elected", "Eligible", "Jailed", "Waiting", "Inactive"],
        datasets: [{
          data: [0, 0, 0, 0, 0],
          backgroundColor: ["#00d68f", "#0abde3", "#ff4757", "#ffaa00", "#6b7590"],
          borderColor: "#161b27",
          borderWidth: 3,
        }],
      },
      options: {
        cutout: "65%",
        plugins: {
          legend: { position: "bottom", labels: { padding: 12 } },
        },
      },
    });

    /* --- Connected peers line chart --- */
    const peersCtx = getCanvas("peers");
    const peersChart = new Chart(peersCtx, {
      type: "line",
      data: {
        labels: [],
        datasets: [
          {
            label: "Peers",
            data: [],
            borderColor: "#6c5ce7",
            backgroundColor: "#6c5ce718",
            fill: true,
            tension: .35,
            pointRadius: 0,
            borderWidth: 2,
          },
        ],
      },
      options: {
        scales: {
          x: { display: false },
          y: { beginAtZero: true },
        },
        plugins: {
          legend: { display: false },
        },
      },
    });

    charts[nodeIndex] = { cpuMem: cpuMemChart, validators: validatorsChart, peers: peersChart };
  }

  /* ── Update charts with fresh data ────────────────────── */
  function update(nodeIndex, data) {
    const c = charts[nodeIndex];
    if (!c) return;

    const h = ensureHistory(nodeIndex);
    const label = timeLabel();

    pushRolling(h.labels, label);

    /* CPU / Memory */
    if (data.status) {
      pushRolling(h.cpu, data.status.cpuLoad);
      pushRolling(h.mem, data.status.memLoad);
    } else {
      pushRolling(h.cpu, 0);
      pushRolling(h.mem, 0);
    }
    c.cpuMem.data.labels = [...h.labels];
    c.cpuMem.data.datasets[0].data = [...h.cpu];
    c.cpuMem.data.datasets[1].data = [...h.mem];
    c.cpuMem.update("none");

    /* Slots – compute delta to detect block production */
    if (data.status) {
      const curP = data.status.countLeader;
      const delta = h._prevProposed != null ? Math.max(0, curP - h._prevProposed) : 0;
      h._prevProposed = curP;
      pushRolling(h.slots, delta > 0);
    } else {
      pushRolling(h.slots, false);
    }

    /* Validators doughnut – use network breakdown if available */
    if (data.validatorBreakdown) {
      const b = data.validatorBreakdown;
      c.validators.data.datasets[0].data = [b.elected, b.eligible, b.jailed, b.waiting, b.inactive];
      c.validators.update("none");
    } else if (data.status) {
      const live  = data.status.liveValidators;
      const total = data.status.totalValidators;
      c.validators.data.datasets[0].data = [live, 0, 0, 0, Math.max(0, total - live)];
      c.validators.update("none");
    }

    /* Peers */
    if (data.status) {
      pushRolling(h.peers, data.status.connectedPeers);
    } else {
      pushRolling(h.peers, 0);
    }
    c.peers.data.labels = [...h.labels];
    c.peers.data.datasets[0].data = [...h.peers];
    c.peers.update("none");
  }

  /* ── Update slot strip (block production indicator) ────── */
  function updateSlotStrip(panel, nodeIndex) {
    const strip = panel.querySelector("[data-slot-strip]");
    if (!strip) return;

    const h = history[nodeIndex];
    if (!h) return;

    const max = MAX_POINTS();

    /* Ensure the right number of box elements exist */
    while (strip.children.length < max) {
      const box = document.createElement("div");
      box.className = "slot-strip__box";
      strip.appendChild(box);
    }
    while (strip.children.length > max) {
      strip.removeChild(strip.lastChild);
    }

    /* Update box classes based on slot history */
    const boxes = strip.children;
    const offset = max - h.slots.length;
    for (let i = 0; i < max; i++) {
      const produced = i >= offset && h.slots[i - offset];
      boxes[i].classList.toggle("slot-strip__box--produced", produced);
    }
  }

  /* ── Update gauges (these are SVG, not Chart.js) ──────── */
  function updateGauges(panel, data) {
    if (!data.status) return;

    const circumference = 2 * Math.PI * 52; // r=52

    [
      { key: "cpu", value: data.status.cpuLoad },
      { key: "mem", value: data.status.memLoad },
    ].forEach(({ key, value }) => {
      const fill = panel.querySelector(`[data-gauge-fill="${key}"]`);
      const text = panel.querySelector(`[data-gauge-text="${key}"]`);
      if (!fill || !text) return;

      const pct = Math.min(100, Math.max(0, value));
      const offset = circumference - (pct / 100) * circumference;
      fill.style.strokeDashoffset = offset;

      /* colour thresholds */
      const level = pct < 60 ? "ok" : pct < 85 ? "warn" : "crit";
      fill.setAttribute("data-level", level);

      text.textContent = pct.toFixed(1) + "%";
    });
  }

  /* ── Init ─────────────────────────────────────────────── */
  applyDefaults();

  return { create, update, updateSlotStrip, updateGauges };
})();
