# ☠ DeadDrop

> **When connectivity fails, coordination should not fail with it.**

Offline-first emergency incident reporting and tracking. No internet. No central server. No single point of failure.

Built for the hackathon theme: **SYSTEMS UNDER SIEGE — Rethinking Digital Resilience.**

---

## What it does

| Feature | How |
|---|---|
| Create incident reports | Category, priority, GPS location, signed with your private key |
| Transfer reports | QR codes scanned between devices — no network needed |
| Verify authenticity | ECDSA P-256 signature checked on every import |
| Detect duplicates | Scores category + GPS distance + shared words, shows reasons |
| Track status | Pending → Acknowledged → In Progress → Resolved (forward-only, replay-proof) |
| Tamper evidence | Hash-chained signed audit log — any edit breaks the chain |
| Works offline | Service worker caches everything on first visit |

## Architecture

```
No server. Each device runs the whole system.

┌─ Phone (reporter) ──────────────┐         ┌─ Laptop (command post) ──────────┐
│  UI         index.html          │         │  same stack                       │
│  Protocol   app.js              │◄──QR───►│                                   │
│  Rules      rules.js            │         │                                   │
│  Duplicates duplicates.js       │         │                                   │
│  Crypto     crypto.js (P-256)   │         │                                   │
│  Storage    db.js (IndexedDB)   │         │                                   │
│  Audit      audit.js (hash chain│         │                                   │
│  Offline    sw.js (precache)    │         │                                   │
└─────────────────────────────────┘         └───────────────────────────────────┘
            QR on screen → camera, no network required
```

Four QR message types:
- `deaddrop.identity` — share your public key
- `deaddrop.incident` — signed report
- `deaddrop.receipt` — signed acknowledgement
- `deaddrop.status` — signed status update (forward-only enforced)

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # run all tests
npm run build      # production build → dist/
```

For device testing (camera needs HTTPS):
```bash
npx vite --https
```
Or deploy to Netlify — drag the `dist/` folder.

## Team

| Person | Owns |
|---|---|
| Arshiya | `index.html`, `src/style.css`, UI in `src/app.js` |
| Yuvraj | `src/rules.js`, `src/duplicates.js`, `src/qr.js`, protocol functions in `src/app.js`, `tests/` |
| Adeeb | `vite.config.js`, `public/sw.js`, `src/geo.js`, `src/offline.js` |
| Sanjay | `README.md`, `docs/` |

## Security model

- Private keys are generated once per device using Web Crypto API with `extractable: false` — they never leave the device.
- Every report, receipt and status update is signed. Any edit breaks the ECDSA signature.
- The audit log is hash-chained: each entry contains the SHA-256 hash of the previous entry. Deleting or reordering entries is detectable.
- Status can only move forward. A replayed "Pending" QR cannot overwrite "Resolved".
- Duplicate scoring is explainable — the UI shows the reasons ("same category, 45 m apart, shared words: smoke, block").

See [`docs/threat-model.md`](docs/threat-model.md) for the full model.
