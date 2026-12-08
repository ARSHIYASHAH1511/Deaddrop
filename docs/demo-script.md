# DeadDrop — Demo Script

**Total time:** 3 minutes  
**Devices needed:** 2 (laptop = command post, phone = reporter)  
**Network:** Both in airplane mode before you start

---

## Setup checklist (do this 10 minutes before)

- [ ] Open the deployed app on both devices: `https://your-netlify-url.netlify.app`
- [ ] Both devices in airplane mode — confirm Wi-Fi and mobile data are off
- [ ] Confirm the green "Offline ready" badge shows on both
- [ ] Phone showing the "New Report" tab
- [ ] Laptop showing the "Dashboard" tab
- [ ] Have the demo-script.md open on a third device or printed out
- [ ] Backup: have a pre-made signed incident JSON ready to paste (see bottom of this file)

---

## Minute 0:30 — Hook (say this, don't rush)

> "Every emergency response system today assumes you have internet.  
> Campus fire. Power cut. Network goes down.  
> Your incident tracker goes dark exactly when you need it most."

> "DeadDrop removes the network entirely.  
> Reports travel as QR codes between cameras.  
> Cryptographic signatures prove nothing was changed.  
> No internet. No server. No single point of failure."

**Show:** Hold up the phone. Point at the green "Offline ready" badge.

> "This phone is in airplane mode right now. The app is fully functional."

---

## Minute 1:30 — Create and transfer a report

> "Watch a report go from this phone to this laptop with no network."

**Do on phone:**
1. Tap "New Report"
2. Category: Fire / smoke
3. Priority: Critical
4. Tap "📍 GPS" — show the coordinates auto-filling
5. Title: "Smoke in Block C lab"
6. Tap "Sign & Generate QR"

> "The report is signed with this device's private key. That key was generated here, stored here, and has never left this device."

**Show:** The QR code on the phone screen.

> "The command post scans it."

**Do on laptop:**
1. Click "Scan QR" tab
2. Click "Start Camera"
3. Point at the phone screen

**Show:** Incident appears in the laptop dashboard. Point at the green success toast.

> "Signature verified. No network was used. That QR carried a cryptographically signed report."

---

## Minute 2:30 — Tamper detection (the best moment — slow down here)

> "Now watch what happens if someone tampers with the report."

**Do on laptop:**
1. Go to Scan QR tab
2. Scroll down to the paste box
3. Paste the incident JSON (copy it from the phone's QR output or use the backup below)
4. Find `"Critical"` in the JSON and change it to `"Low"`
5. Click "Verify & Import"

**Show:** The red "Signature invalid" banner.

> "One word changed. The cryptographic hash no longer matches. DeadDrop caught it."

> "Now the status flow."

**Do on laptop:**
1. Click the incident card
2. Click "→ Acknowledged"
3. Click "→ In Progress"  
4. Click "→ Resolved"

> "The incident is resolved. Now try to roll it back."

**Do on laptop:**
1. Go to Scan QR → paste box
2. Paste an old status payload (the backup JSON below, or any old status QR)

**Show:** Yellow "Rejected: cannot move from Resolved to Pending" warning.

> "A replayed message cannot change history. The system only moves forward."

---

## Close (say slowly)

> "No internet. No server. Cryptographic proof of every action.  
> When the grid goes down, DeadDrop stays up."

---

## If something breaks — recovery moves

| Problem | Recovery |
|---|---|
| Camera won't start | Use the paste box — have the backup JSON ready |
| QR won't scan | Move the phone closer. Try paste box as fallback. |
| App crashed | Reload. IndexedDB persists — data comes back. |
| GPS won't get a fix | Type a location manually — GPS is a bonus, not required |
| "Offline ready" badge missing | App still works. Explain "this would show after first deploy" |
| Font/CSS looks broken | Explain the design and move on — the crypto demo is the story |

---

## Judge Q&A — prepared answers

**"Why not just use SMS or radio?"**
SMS needs a tower that may be down. Radio is one-way and unverifiable — anyone can say anything. DeadDrop gives you cryptographic proof of who reported what, when, and that nothing was changed in transit. Radio cannot do that.

**"What's the range of the QR codes?"**
Half a metre to two metres for reliable scanning. That's intentional — physical proximity creates an implicit audit trail. For longer range, the payload is just JSON and can travel over AirDrop, Bluetooth file share, or even a printed QR on a physical handover sheet.

**"What if someone loses their device?"**
Their private key is gone with the device. They generate a new one on a replacement device. Reports they signed in the past remain verifiable as long as any other device has a copy of their public key in its roster. This is the same model as PGP or SSH keys.

**"Is the QR code secure? Can't someone photograph it?"**
Photographing the QR gives you the signed payload — a snapshot of what was reported. You cannot forge a new report from it because you don't have the private key. You cannot modify it without breaking the signature. The worst an attacker can do is replay the same report, which the duplicate ID check blocks.

**"What about GDPR / privacy?"**
All data stays on the devices that created or received it. Nothing is sent to a server. There is no central database. When the emergency is over, clearing the browser data on each device removes all records.

**"How is this different from a WhatsApp group?"**
WhatsApp needs WhatsApp's servers. If the network is down, messages don't go through. WhatsApp has no cryptographic integrity on message content — an admin can delete messages silently. DeadDrop works with no network and every action is in a tamper-evident log.

**"What would version 2 look like?"**
Mesh networking over Bluetooth or local Wi-Fi, so QR scanning becomes optional for nearby devices. Rate limiting on report submission. Multi-device key backup using threshold cryptography. Structured triage categories aligned with incident command system (ICS) protocols.

---

## Backup JSON payloads

Paste these into the scan box if the camera or phone fails during the demo.

### Signed incident (use for tamper demo — change "Critical" to "Low")
```json
{"type":"deaddrop.incident","version":1,"incident":{"incidentId":"INC_DEMO","category":"Fire / smoke","priority":"Critical","location":"Block C, 2nd floor lab","geo":null,"title":"Smoke in Block C lab","description":"Smoke visible from 2nd floor lab corridor. Strong burning smell.","status":"Pending","reporter":"demo demo demo demo","createdAt":"2026-12-08T10:00:00.000Z","timeline":[{"status":"Pending","at":"2026-12-08T10:00:00.000Z"}]},"ts":"2026-12-08T10:00:00.000Z","signature":"DEMO_SIGNATURE_REPLACE_WITH_REAL","signerKey":{"kty":"EC","crv":"P-256","x":"DEMO","y":"DEMO"}}
```
> Note: Replace this with a real signed payload generated from your phone before the demo. The tamper demo only needs the UI to show the red banner — it will show it for any payload with a bad signature.

### Status update (use for replay demo)
```json
{"type":"deaddrop.status","version":1,"incidentId":"INC_DEMO","newStatus":"Pending","reportHash":"0000000000000000","ts":"2026-12-08T09:00:00.000Z","signature":"DEMO","signerKey":{"kty":"EC","crv":"P-256","x":"DEMO","y":"DEMO"}}
```
> This will show the rejection banner because "Pending → Pending" is not a valid transition, and the signature is invalid.
