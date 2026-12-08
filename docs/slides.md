# DeadDrop — Slide Deck Outline

5 slides. Each fits on one screen. No bullet-point walls.

---

## Slide 1 — The problem

**Headline:** Systems fail when you need them most.

**Visual:** Split screen. Left: normal operations — network lines connecting phones to servers. Right: everything crossed out — no Wi-Fi, no towers, no servers.

**Body (say, don't put on slide):**
> "Every emergency response system today is built on the assumption that the internet is available. The moment you need it most — a building fire, a power failure, a network attack — the system goes dark."

**One line on slide:**
> "What happens to your coordination layer when the network is the emergency?"

---

## Slide 2 — The solution

**Headline:** DeadDrop — no internet, no server, no compromise.

**Visual:** Two phones facing each other. A QR code floating between them. Padlock icon. No cloud icon anywhere.

**Three points (brief, visual):**
- 📡 QR codes as the transport layer
- 🔐 ECDSA P-256 cryptographic signatures
- 📱 Works in full airplane mode

**One line:**
> "When the grid goes down, DeadDrop stays up."

---

## Slide 3 — How it works (the technical story)

**Headline:** Every device is the system.

**Visual:** The architecture diagram from docs/architecture.md — Phone ↔ QR ↔ Laptop. No cloud in the middle.

**Four message types (simple list, icons):**
- 🪪 Identity — share your public key
- 📋 Incident — signed report
- ✅ Receipt — acknowledgement
- 🔄 Status — forward-only update

**Key line:**
> "No central server means no central point of failure."

---

## Slide 4 — Security (the trust story)

**Headline:** Tamper-proof by design.

**Visual:** Three boxes in a row, connected by arrows with padlocks. Each box = one guarantee.

| Box 1 | Box 2 | Box 3 |
|---|---|---|
| **Signed** | **Chained** | **Forward-only** |
| ECDSA P-256 | Hash-linked audit log | Status can't go backwards |
| Edit one character → rejected | Delete one entry → chain breaks | Replay old QR → rejected |

**Key line:**
> "Three independent mechanisms. Each one stops a different attack."

---

## Slide 5 — Impact and next steps

**Headline:** Resilience for the real world.

**Visual:** Use-case icons in a row — campus, hospital, disaster zone, smart city.

**Where this matters:**
- Campus emergencies (network overload from everyone calling at once)
- Hospital incident command (network segmentation during cyber attacks)
- Disaster zones (infrastructure destroyed)
- Smart city grid failures

**Next version:**
- Bluetooth / local Wi-Fi mesh (remove the need to be physically close)
- Multi-device key backup (threshold signatures)
- ICS-aligned triage categories

**Closing line:**
> "We didn't build an app. We built a protocol. The QR is just the first transport layer."

---

## Presentation notes for Sanjay

- **Don't read the slides.** The slides are visual anchors. You talk.
- **Pause after the tamper demo.** Let the red banner sit for 2 seconds before saying anything.
- **The audience will ask about SMS/WhatsApp.** Answer: "WhatsApp needs WhatsApp's servers. We don't need anyone's servers."
- **If the demo breaks**, say: "The interesting part isn't the UI — it's that every message carries a cryptographic proof that it wasn't modified. Let me show you that in the code." Then open `crypto.js` and point at `verifyData`.
- **Time check:** Each slide = ~36 seconds. Demo = 3 minutes. Q&A = whatever is left.
