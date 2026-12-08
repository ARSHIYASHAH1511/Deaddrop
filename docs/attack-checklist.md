# DeadDrop — Pre-Demo Attack Checklist

Run these tests on the live build before you present. Each one takes under 60 seconds.

---

## 1. Tamper detection ✓

**Steps:**
1. Create a report on the phone. Copy the QR JSON.
2. Paste into the laptop scan box.
3. Change any single character in the payload.
4. Click Verify.

**Expected:** Red "Signature invalid" banner.  
**If it passes anyway:** Critical bug — do not demo until fixed.

---

## 2. Status replay ✓

**Steps:**
1. Create a report. Set status to Resolved via the detail panel.
2. Go to Scan → paste box.
3. Paste any old status payload with `"newStatus": "Pending"`.
4. Click Verify.

**Expected:** Yellow "Rejected: cannot move from Resolved to Pending."  
**If it accepts:** `rules.js` is not wired to `handleScan` — fix before demo.

---

## 3. Offline works ✓

**Steps:**
1. Load the app on the phone with Wi-Fi on.
2. Wait for the green "Offline ready" badge.
3. Turn on airplane mode.
4. Hard-reload the page (Ctrl+Shift+R).

**Expected:** App loads fully. Badge still shows.  
**If it fails:** Service worker not registered — Adeeb needs to fix `sw.js`.

---

## 4. Duplicate detection ✓

**Steps:**
1. Create a report: Fire / smoke, Block C.
2. Create a second report within 5 minutes: Fire / smoke, Block C 2nd floor, similar title.

**Expected:** Yellow duplicate warning on the second report.  
**If no warning:** `findDuplicates` threshold may be too high or not wired.

---

## 5. Audit chain verification ✓

**Steps:**
1. Create 3 reports. Update 2 statuses.
2. Go to Audit Log tab.
3. Click "Verify Chain".

**Expected:** Green "Chain intact" banner.  
**Then:** Open DevTools → Application → IndexedDB → audit → edit one field → click Verify Chain again.  
**Expected:** Red "Broken at entry N" banner.

---

## 6. Identity QR ✓

**Steps:**
1. Click "My Identity" on the phone.
2. Scan the identity QR with the laptop.
3. Create a report on the phone and scan it on the laptop.

**Expected:** Report imports with no "unverified sender" warning (since the key is now in the roster).

---

## 7. GPS coordinates ✓

**Steps:**
1. On the phone (outdoor or near a window), tap "📍 GPS" on the report form.

**Expected:** Coordinates auto-fill with accuracy in metres.  
**Note:** Works in airplane mode. GPS is a hardware function, not a network function.

---

## 8. Two-way transfer ✓

**Steps:**
1. Create report on phone → scan on laptop.
2. Update status on laptop → generate Status QR → scan on phone.

**Expected:** Both devices show the same incident with the same status.

---

## Go / No-go

If tests 1, 2, and 3 all pass: **go ahead with the demo.**  
If any of 1, 2, 3 fail: fix before presenting. These are the three moments in the demo script.
