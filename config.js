/**
 * Klever Node Monitoring - Central Configuration
 *
 * Define all your nodes here. Each node entry requires:
 *   - name:       Display name for the node tab
 *   - host:       IP or hostname of the node (port 8080 API)
 *   - wallet:     Klever wallet address for balance / delegation queries
 *   - blsKey:     BLS public key (from validatorkey.pem) for validator stats
 *
 * Optional per-node overrides:
 *   - port:       Node API port (default: 8080)
 *   - protocol:   "http" or "https" (default: "http")
 *   - isValidator: Set false to skip validator-specific queries (default: true)
 */

const CONFIG = {
  /* ── Nodes ─────────────────────────────────────────────── */
  nodes: [
    {
      name: "Validator 1",
      host: "192.168.1.100",
      port: 8080,
      wallet: "klv1xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
      blsKey: "your_bls_key_here",
      isValidator: true,
    },
    // {
    //   name: "Validator 2",
    //   host: "192.168.1.101",
    //   port: 8080,
    //   wallet: "klv1yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy",
    //   blsKey: "your_bls_key_2_here",
    //   isValidator: true,
    // },
  ],

  /* ── Refresh Settings ──────────────────────────────────── */
  refreshIntervalSeconds: 4,        // How often to poll node APIs (matches 4s block time)
  priceRefreshIntervalSeconds: 60,  // How often to poll price API
  chartHistoryPoints: 60,           // Number of data points kept in charts

  /* ── External APIs ─────────────────────────────────────── */
  kleverMainnetAPI: "https://api.mainnet.klever.org/v1.0",

  /* ── Assets to track (tokenomics) ──────────────────────── */
  trackedAssets: ["KLV", "KFI"],

  /* ── Authentication (optional) ─────────────────────────── */
  // Set enabled: true to require a password before showing the dashboard.
  // The passwordHash is a SHA-256 hex digest of your chosen password.
  // Use the included hash-password.html tool to generate a hash,
  // or run in a browser console:
  //   crypto.subtle.digest("SHA-256", new TextEncoder().encode("your-password"))
  //     .then(b => console.log([...new Uint8Array(b)].map(x => x.toString(16).padStart(2,"0")).join("")))
  auth: {
    enabled: false,
    passwordHash: "", // SHA-256 hex hash of your password
  },
};
