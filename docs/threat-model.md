# DeadDrop — Threat Model

This document covers every attack we considered, what we built to stop it, and what we explicitly left out of scope and why.

---

## Attacks we defend against

### 1. Forged incident report

**Scenario:** Attacker creates a fake "All clear" report with no real signing key, or generates their own key pair and tries to submit reports as an authorised responder.

**Attack vector:** Craft a JSON payload matching the `deaddrop.incident` schema and display it as a QR code.

**Defence:** `verifyData(signerKey, payload, signature)` in `crypto.js` checks the ECDSA P-256 signature on every import. A forged report with no valid key fails. A report signed by an unknown key is imported but flagged as "unverified sender" — the operator must decide whether to trust it. Out-of-band verification (verbally confirm the fingerprint's last 4 chars) is documented in the demo script.

**What a judge can test:** Paste a valid incident JSON into the scan box. Change one character anywhere. Click Verify. See the red "Signature invalid" banner.

---

### 2. Tampered report in transit

**Scenario:** Attacker photographs a QR code on a reporter's screen, edits the JSON (e.g. changes priority from Critical to Low, or changes the location), and re-encodes it as a new QR.

**Attack vector:** Any edit to the signed payload.

**Defence:** The ECDSA signature covers the full JSON string of the payload object via SHA-256. Even changing `"Critical"` to `"Low"` (8 characters → 3 characters) produces an entirely different digest. The signature check fails.

**Cryptographic note:** ECDSA P-256 with SHA-256 provides 128-bit security. Breaking it is computationally infeasible.

---

### 3. Status replay attack

**Scenario:** Incident is Resolved. Attacker re-scans a legitimate signed QR that said "Pending" or "Acknowledged" to roll the status back and re-open a closed incident.

**Attack vector:** Old signed status QR, re-scanned later.

**Defence:** `canTransition(from, to)` in `rules.js` enforces strict forward-only movement through `['Pending', 'Acknowledged', 'In Progress', 'Resolved']`. Any move that is not strictly forward — including same-status and all backwards moves — returns `false` and the update is rejected with a warning: "Rejected: cannot move from Resolved to Pending."

**Why we don't use timestamps:** Clocks on offline devices can drift. The forward-only rule works without trusting any clock.

---

### 4. Audit log tampering

**Scenario:** Responder wants to hide that they changed a status or deleted a report. They edit or delete an audit entry.

**Attack vector:** Direct manipulation of IndexedDB audit store (requires physical access to the device and browser DevTools).

**Defence:** Each audit entry contains `prevHash` — the SHA-256 of the previous entry's full content. `verifyChain()` recomputes every hash in order. Any deletion, insertion, or edit breaks the chain at a detectable index. The UI's "Verify Chain" button runs this check and shows exactly where the break occurs.

**Demo moment:** Open DevTools → Application → IndexedDB → audit store → edit any field → click "Verify Chain" → see "Broken at entry N".

---

### 5. Identity spoofing

**Scenario:** Attacker claims to be the official command post by displaying a QR code with a crafted fingerprint string.

**Attack vector:** Craft an identity QR with `fingerprint: "0000 0000 0000 0000"` or any chosen value.

**Defence:** Fingerprints are computed as `SHA-256(publicKeyJwk)`, truncated and formatted. You cannot choose your fingerprint — it is derived from your key. If an attacker crafts a fingerprint, the reports they sign will verify against their actual key, not the claimed fingerprint. Out-of-band verbal confirmation ("say the last 4 hex chars aloud") is the final trust step.

---

### 6. Duplicate flooding

**Scenario:** Attacker or panicked bystander floods the system with 50 reports of the same incident, clogging the dashboard.

**Attack vector:** Rapid report creation from one device.

**Defence:** `findDuplicates()` scores every new report against existing ones. Reports within 60 minutes of the same category, similar location, and similar text score above the 0.5 threshold and are flagged with reasons. The operator sees the warning and can ignore the duplicate.

**Current limitation:** The UI warns but does not block. Rate-limiting is a next version feature.

---

## What we do NOT defend against

| Threat | Why out of scope |
|---|---|
| Physical device theft | OS-level full-disk encryption handles this. Not our layer. |
| Compromised device at boot | If the OS is compromised before the app runs, all bets are off. Same threat model as mobile banking. |
| Denial of service by destroying devices | Physical resilience (redundant copies, backup devices) is an operational concern. |
| Nation-state cryptanalysis of P-256 | Out of scope for a campus emergency system. NIST P-256 is used by TLS and banking. |
| Social engineering | ("Just tell me the incident verbally") — not a software problem. |

---

## Trust model

```
Device A trusts a report from Device B IF:
  (a) Device B's identity QR has been scanned → public key in roster
  AND
  (b) The incident QR's signature verifies against that public key

Without (a), the report is accepted with an "unverified sender" note.
This is intentional — in a real emergency you may need to accept
reports from unknown devices. Tamper detection still works regardless.
```

**Why accept unverified senders?** In a genuine crisis, a bystander with no prior key exchange should be able to report a fire. Requiring pre-registration would exclude the very people most likely to have new information. The signature still guarantees the report wasn't modified in transit — it just doesn't tell you who the sender is.

---

## Cryptographic primitives used

| Primitive | Purpose | Standard |
|---|---|---|
| ECDSA P-256 | Sign and verify all messages | NIST FIPS 186-4 |
| SHA-256 | Hash payloads for signing; audit chain links | NIST FIPS 180-4 |
| Web Crypto API | Browser-native crypto, `extractable: false` | W3C WebCrypto |
| IndexedDB | Persistent local storage | W3C IndexedDB |

All cryptography uses the browser's built-in Web Crypto API. No third-party crypto libraries. No server-side key storage.
