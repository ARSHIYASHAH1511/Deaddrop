# DeadDrop — 3-Minute Demo Script

**Setup before the demo:**
- Two devices open to the app (laptop = command post, phone = reporter)
- Both in airplane mode
- Laptop showing the Dashboard tab

---

## Minute 1 — The problem

> "Every emergency response system today assumes you have internet. Campus fire, power cut, network down — your incident tracker is gone."

> "DeadDrop works without internet, without a server, without anything except two devices and a camera."

**Show:** Turn on airplane mode on the phone. The app still loads. The "Offline ready" badge is green.

---

## Minute 2 — Report → Transfer → Verify

> "The reporter creates an incident."

**Do:** On the phone, fill out a report — Fire / smoke, Critical, tap GPS, write "Smoke in Block C lab".

> "Every report is cryptographically signed with this device's private key. The key never leaves the phone."

**Do:** Tap "Sign & Generate QR". A QR appears.

> "The command post scans it."

**Do:** On the laptop, go to Scan QR → Start Camera → point at the phone screen.

> "It verifies the signature, checks for duplicates, and imports it. No network touched."

**Show:** Incident appears on the laptop dashboard.

---

## Minute 3 — Tamper detection (the best moment)

> "What if someone intercepts the QR and changes the priority from Critical to Low?"

**Do:** Go back to Scan → paste box. Paste the QR JSON. Change `"Critical"` to `"Low"`. Click Verify.

> "Signature invalid. The hash doesn't match. DeadDrop caught it."

**Show:** Red error banner.

> "Now watch the status flow."

**Do:** On the laptop, open the incident → click "→ Acknowledged" → "→ In Progress" → "→ Resolved".

> "Try to scan an old status QR that says Pending."

**Do:** Paste an old status payload. Show the "Rejected: cannot move from Resolved to Pending" warning.

> "The system cannot be rolled back. No replayed message changes history."

**Close:** "When the grid goes down, DeadDrop stays up."

---

## Likely judge questions

**"Why not just use SMS or radio?"**  
SMS needs a tower. Radio is one-way and unverifiable. DeadDrop gives you cryptographic proof of who reported what, when, and that nothing was changed.

**"What's the range?"**  
QR codes work at 0.5–2 metres. That's intentional — you physically hand off information, which is an audit trail in itself. For longer range, the payload can be shared over any channel (AirDrop, Bluetooth file share) since it's just JSON.

**"What if someone loses their device?"**  
Their key is gone. They generate a new one. Historical reports they signed remain verifiable as long as someone else has a copy. This is the same model as PGP.

**"Does it scale?"**  
For a campus emergency with 10–50 responders, yes. For city-scale, you'd want mesh networking on top of this protocol — that's the next version.
