# Klever Node Monitor

A modern, self-contained web dashboard for monitoring [Klever](https://klever.org) blockchain validator nodes. No build tools, no backend — just open `index.html` in a browser.

![Dark Theme Dashboard](https://img.shields.io/badge/theme-dark-1e2536?style=flat-square) ![No Dependencies](https://img.shields.io/badge/backend-none-6c5ce7?style=flat-square) ![License](https://img.shields.io/badge/license-MIT-00d68f?style=flat-square)

## Features

- **Multi-node monitoring** — define all your nodes in a single config file, each gets its own tab
- **Real-time metrics** — auto-refreshing data from node APIs (configurable interval)
- **Validator performance** — rating, block production, leader/consensus stats, missed blocks
- **System resources** — CPU & memory usage with animated gauges and historical charts
- **Network overview** — connected peers, live validators, TX pool, peak TPS
- **Financials** — wallet balance, claimable rewards, delegation stats, USD conversion via live KLV price
- **Epoch & slot tracking** — current epoch, block heights, sync status
- **Charts** — CPU/MEM over time, block production, peer count, validator distribution (doughnut)
- **Optional password protection** — SHA-256 hashed password for public hosting
- **Modern dark theme** — custom scrollbars, smooth transitions, responsive layout

## Quick Start

1. **Clone the repository**

   ```bash
   git clone https://github.com/YOUR_USER/klever-node-monitoring.git
   cd klever-node-monitoring
   ```

2. **Configure your nodes**

   Edit `config.js` and replace the example node with your actual node details:

   ```js
   nodes: [
     {
       name: "My Validator",
       host: "192.168.1.100",    // Node IP or hostname
       port: 8080,               // Node API port (default: 8080)
       protocol: "http",         // "http" or "https" (default: "http")
       wallet: "klv1...",        // Your wallet address
       blsKey: "your_bls_key",  // BLS key from validatorkey.pem
       isValidator: true,
     },
   ],
   ```

3. **Open the dashboard**

   Open `index.html` directly in a browser, or serve it with any static HTTP server:

   ```bash
   # Python
   python3 -m http.server 3000

   # Node.js
   npx serve .
   ```

4. **Done** — the dashboard will start polling your nodes automatically.

## Configuration

All settings live in [`config.js`](config.js):

| Setting | Default | Description |
|---------|---------|-------------|
| `nodes` | `[]` | Array of node definitions (see above) |
| `refreshIntervalSeconds` | `30` | How often to poll node APIs |
| `priceRefreshIntervalSeconds` | `60` | How often to fetch KLV/USDT price |
| `chartHistoryPoints` | `60` | Number of data points retained in charts |
| `kleverMainnetAPI` | `https://api.mainnet.klever.org/v1.0` | Klever mainnet API base URL |
| `trackedAssets` | `["KLV", "KFI"]` | Assets to track for tokenomics |
| `auth.enabled` | `false` | Enable password protection |
| `auth.passwordHash` | `""` | SHA-256 hex hash of password |

## Password Protection

To protect the dashboard when hosting on a public server:

1. Open `hash-password.html` in your browser
2. Enter your desired password and click **Generate SHA-256 Hash**
3. Copy the hash and update `config.js`:

   ```js
   auth: {
     enabled: true,
     passwordHash: "your_sha256_hash_here",
   },
   ```

The password is never stored in plaintext. Authentication persists for the browser session (cleared when the tab is closed).

## Node API Endpoints Used

The dashboard queries these endpoints on each configured node:

| Endpoint | Data |
|----------|------|
| `http://<host>:8080/node/status` | Node metrics, sync status, system resources |
| `http://<host>:8080/validator/statistics` | Validator performance (requires BLS key) |
| `http://<host>:8080/address/<wallet>` | Account balance and claimable rewards |

External APIs:

| API | Purpose |
|-----|---------|
| Klever Mainnet API | Validator details, delegation info |
| CoinGecko API | KLV/USD price (primary, CORS-friendly) |
| CoinCap API | KLV/USD price (fallback) |

## Project Structure

```
klever-node-monitoring/
├── config.js              # Central configuration
├── index.html             # Dashboard page
├── hash-password.html     # Password hash generator utility
├── css/
│   └── style.css          # Dark theme styles
└── js/
    ├── api.js             # API communication layer
    ├── charts.js          # Chart.js chart management
    └── app.js             # Main app (tabs, auth, rendering)
```

## Browser Requirements

- Modern browser with ES2017+ support (Chrome, Firefox, Edge, Safari)
- `crypto.subtle` API (required for password hashing — available in all modern browsers, requires HTTPS or localhost)

## CORS Note

Node APIs run on HTTP port 8080. If you serve the dashboard from a different origin, you may encounter CORS issues. Solutions:

- Serve the dashboard from the same machine/network as the nodes
- Use a reverse proxy (nginx/caddy) to proxy node API requests
- Configure your node to allow CORS headers

## License

MIT
