# DeadDrop Threat Model

## What we protect against

### 1. Forged reports
**Attack:** Someone creates a fake incident report and scans it in.  
**Defence:** Every report carries an ECDSA P-256 signature from the reporter's private key. `verifyData()` checks this on every import. A forged report with no matching public key fails immediately. A report with a valid key but edited content fails because the signature covers the full payload JSON.

### 2. Tampered reports in transit
**Attack:** Someone intercepts a QR code (e.g. photographs the screen), edits the JSON, reprints it.  
**Defence:** Any change to the JSON — even one character — produces a different SHA-256 digest, breaking the ECDSA signature. The UI shows "Signature invalid — this report may have been tampered with" and refuses to import.

### 3. Status replay
**Attack:** An attacker re-scans an old "Pending" or "Acknowledged" QR to roll back a "Resolved" incident.  
**Defence:** `canTransition(from, to)` in `rules.js` enforces forward-only movement. `Resolved → Pending` returns false and the update is rejected silently with a warning.

### 4. Audit log tampering
**Attack:** Someone deletes or edits an audit entry to hide their actions.  
**Defence:** Each entry stores the SHA-256 hash of the previous entry (`prevHash`). `verifyChain()` recomputes every hash in sequence. Any deletion, insertion or edit breaks the chain at a detectable position.

### 5. Fake identity
**Attack:** Someone claims to be the official command post by sharing a QR code with a crafted fingerprint.  
**Defence:** Fingerprints are derived from the public key hash — you can't choose your fingerprint. Out-of-band verification (verbally confirm the last 4 hex chars) is the final step, documented in the demo script.

## What we do NOT protect against

| Threat | Why out of scope |
|---|---|
| Physical device theft | OS-level encryption (not our layer) |
| Compromised device before key generation | Web Crypto threat model — same as banking apps |
| Denial of service (destroying all devices) | Physical resilience, out of scope for a 4-hour build |
| Mass QR flooding | Rate-limiting UI is a next step |

## Trust model

```
Device A trusts Device B's reports IF:
  1. Device B's identity QR has been scanned (public key in roster), AND
  2. The incident QR's signature verifies against that public key
  
Without step 1, reports are still accepted but flagged as "unverified sender".
This is intentional — in an emergency, you may need to accept reports from
unknown devices while still detecting tampering.
```
