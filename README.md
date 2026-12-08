# ☠ DeadDrop

> **When connectivity fails, coordination should not fail with it.**

Offline-first emergency incident reporting and tracking. No internet. No central server. No single point of failure.

**Hackathon theme:** SYSTEMS UNDER SIEGE — Rethinking Digital Resilience.

[![Tests](https://img.shields.io/badge/tests-passing-4ade80?style=flat-square)](#testing)
[![PWA](https://img.shields.io/badge/PWA-offline--ready-38bdf8?style=flat-square)](#offline)
[![Crypto](https://img.shields.io/badge/crypto-ECDSA%20P--256-fbbf24?style=flat-square)](#security-model)

---

## The problem

Every emergency response system today assumes internet connectivity. Campus fire. Power cut. Network failure. Your incident tracker goes dark exactly when you need it most.

DeadDrop solves this by removing the network entirely. Reports travel as QR codes between device cameras. Cryptographic signatures prove authenticity. Nothing is stored on a server because there is no server.

---

## What it does

| Feature | Detail |
|---|---|
| **Create reports** | Category, priority, GPS location, title, description |
| **Sign reports** | ECDSA P-256 — private key never leaves the device |
| **Transfer via QR** | Scan between devices with no network |
| **Verify on import** | Signature checked automatically, tamper = red banner |
| **Detect duplicates** | Scores category + GPS distance + shared words, shows reasons |
| **Track status** | Pending → Acknowledged → In Progress → Resolved |
| **Replay-proof status** | Forward-only rule — old QRs cannot roll back status |
| **Tamper-evident log** | Hash-chained signed audit log — any edit breaks the chain |
| **Fully offline** | Service worker caches everything on first visit |
| **GPS without internet** | Browser Geolocation API works in airplane mode |

---

## Architecture

There is no server. Every device runs the complete system.

```
Static HTTPS host (Netlify)
  │  Sends app files on first visit only. Stores no data.
  │
  ▼
┌─ Phone (reporter) ──────────────┐       ┌─ Laptop (command post) ──────────┐
│  index.html  UI shell           │       │  same stack, same code            │
│  app.js      UI + protocol      │       │                                   │
│  rules.js    status lifecycle   │◄─QR──►│                                   │
│  duplicates  scoring            │       │                                   │
│  crypto.js   ECDSA P-256        │       │                                   │
│  db.js       IndexedDB          │       │                                   │
│  audit.js    hash-chained log   │       │                                   │
│  sw.js       offline cache      │       │                                   │
└─────────────────────────────────┘       └───────────────────────────────────┘
              ▲ QR on screen → camera, zero network ▼
```

### Four QR message types

| Type | Signed payload | Extra check |
|---|---|---|
| `deaddrop.identity` | Public key + fingerprint | Added to trusted roster |
| `deaddrop.incident` | Full incident object | Duplicate scored |
| `deaddrop.receipt` | Incident ID + hash | Hash must match stored report |
| `deaddrop.status` | Incident ID + new status + hash | `canTransition()` must pass |

### QR scan flow

Every scanned or pasted QR goes through 6 steps:

```
1. READ       Decode QR bytes → raw JSON string
2. PARSE      Check type starts with "deaddrop."
3. VERIFY     ECDSA signature check → false = tampered, stop
4. RULES      Duplicate ID check / canTransition() / roster add
5. DUPLICATES findDuplicates() → warn if score ≥ 0.5
6. SAVE       db.saveIncident() + appendAudit()
```

### Storage — IndexedDB (not localStorage)

IndexedDB handles larger payloads and structured queries. No data is ever sent to a server.

```
identity   { keyPair, publicJwk, fingerprint }         — one record
roster     { fingerprint, publicKey, addedAt }         — trusted senders
incidents  { incidentId, category, priority, location,
             geo, title, description, status, timeline[] }
audit      { seq, action, payload, actor, timestamp,
             prevHash, signature }                     — hash-chained
```

---

## Security model

**Private keys** are generated with `extractable: false`. The Web Crypto API physically prevents any JavaScript from reading or exporting the raw key bytes. It never leaves the device in any form.

**Every message is signed.** Changing even one character in the JSON payload produces a different SHA-256 digest. The ECDSA verification fails and the UI refuses to import.

**The audit log is hash-chained.** Each entry contains the SHA-256 of the previous entry. `verifyChain()` recomputes every hash in sequence — any deletion, reordering or edit breaks the chain at a detectable position.

**Status is forward-only.** `canTransition(from, to)` in `rules.js` rejects any move that isn't strictly forward. A replayed "Pending" status QR when the incident is already "Resolved" is rejected with a warning.

**Duplicate detection is explainable.** The score and reasons ("same category · 45 m apart · shared words: smoke, block") are shown to the operator.

See [`docs/threat-model.md`](docs/threat-model.md) for the full attack matrix.

---

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # all tests (node --test)
npm run build      # production build → dist/
npm run preview    # preview the production build
```

**For device testing** — camera requires HTTPS:
```bash
npx vite --https
# Then open https://<your-local-ip>:5173 on your phone
```

**Or deploy to Netlify** — drag the `dist/` folder to [app.netlify.com/drop](https://app.netlify.com/drop). Free, instant HTTPS.

---

## Testing

```
tests/crypto.test.js     — sign/verify/tamper/hash (4 tests)
tests/rules.test.js      — forward/backward/replay/unknown (4 tests)
tests/duplicates.test.js — scoring/GPS/words/edge cases (7 tests)
```

All 15 tests run in Node.js with no browser needed (`node --test`).

---

## Team

| Person | Files |
|---|---|
| **Arshiya** | `index.html`, `src/style.css`, UI section of `src/app.js` |
| **Yuvraj** | `src/rules.js`, `src/duplicates.js`, `src/qr.js`, protocol section of `src/app.js`, `tests/` |
| **Adeeb** | `vite.config.js`, `public/sw.js`, `src/geo.js`, `src/offline.js` |
| **Sanjay** | `README.md`, `docs/` |

---

## Docs

- [Architecture](docs/architecture.md)
- [Threat model](docs/threat-model.md)
- [Demo script](docs/demo-script.md)
- [Slides outline](docs/slides.md)
- [Attack checklist](docs/attack-checklist.md)
