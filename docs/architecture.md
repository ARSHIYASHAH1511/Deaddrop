# DeadDrop Architecture

## Core principle

There is no server. Every device runs the complete system. QR codes are the only transport between devices.

```
Static HTTPS host (Netlify)
  │  serves app files on first visit only
  │  stores no incident data
  │
  ▼
┌─────────────────────────────────────────────────────────────────┐
│  Any device (phone, laptop, tablet)                              │
│                                                                  │
│  ┌─ UI Layer ──────────────────────────────────────────────┐    │
│  │  index.html · style.css · app.js (Arshiya)              │    │
│  │  Tabs: Dashboard · New Report · Scan QR · Audit Log     │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
│  ┌─ Protocol Layer ────────────────────────────────────────┐    │
│  │  app.js (Yuvraj) — handleScan, buildIncident,           │    │
│  │                     updateStatus, generateStatusQR      │    │
│  │  rules.js         — canTransition (forward-only status) │    │
│  │  duplicates.js    — findDuplicates, duplicateScore      │    │
│  │  qr.js            — buildPayload, renderQR, scanFrame   │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
│  ┌─ Crypto Layer ──────────────────────────────────────────┐    │
│  │  crypto.js — ECDSA P-256, signData, verifyData,         │    │
│  │              hashObject, fingerprint                    │    │
│  │  Private key: extractable:false, never leaves device    │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
│  ┌─ Storage Layer ─────────────────────────────────────────┐    │
│  │  db.js — IndexedDB, 4 stores:                           │    │
│  │    identity  — this device's keypair + fingerprint      │    │
│  │    roster    — trusted public keys from scanned IDs     │    │
│  │    incidents — all incident records                     │    │
│  │    audit     — hash-chained signed log entries          │    │
│  │  audit.js — appendAudit, verifyChain                    │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
│  ┌─ Offline Layer ─────────────────────────────────────────┐    │
│  │  sw.js (Adeeb) — precache on install, skipWaiting       │    │
│  │  offline.js    — register SW, show offline badge        │    │
│  │  geo.js        — Geolocation API (works without internet│    │
│  └─────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
```

## QR scan flow (6 steps)

```
1. READ       scanFrame() decodes raw QR bytes → JSON string
2. PARSE      parsePayload() checks type starts with 'deaddrop.'
3. VERIFY SIG verifyData(signerKey, payload, signature) → bool
              ↳ if false: show "tampered" error, stop
4. CHECK RULES
              incident:  check incidentId not already stored
              status:    canTransition(current, new) must be true
              identity:  add to roster
5. DUPLICATES findDuplicates(candidate, existing) → scored list
              ↳ show warning with reasons if score >= 0.5
6. SAVE       db.saveIncident() + appendAudit()
```

## Four message types

| Type | Signs | Extra check |
|---|---|---|
| `deaddrop.identity` | `{ publicKey, fingerprint }` | Added to roster |
| `deaddrop.incident` | `{ incident }` | Duplicate score |
| `deaddrop.receipt` | `{ incidentId, reportHash }` | Hash matches stored incident |
| `deaddrop.status` | `{ incidentId, newStatus, reportHash }` | canTransition must pass |

## IndexedDB schema

```
identity  { id: 'self', keyPair, publicJwk, fingerprint }
roster    { fingerprint (key), publicKey, addedAt }
incidents { incidentId (key), category, priority, location, geo,
            title, description, status, reporter, createdAt, timeline[] }
audit     { seq (auto), action, payload, actor, timestamp, prevHash, signature }
```
