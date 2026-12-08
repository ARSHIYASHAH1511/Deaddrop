// Owners:
//   Arshiya — UI wiring, rendering, toast, loading, filter bar, detail panel
//   Yuvraj  — protocol functions: onReportSubmit, handleScan, updateStatus, generateStatusQR

import { generateKeyPair, exportPublicKey, signData, verifyData, hashObject, fingerprint } from './crypto.js';
import { db } from './db.js';
import { appendAudit, verifyChain } from './audit.js';
import { canTransition, STATUS_ORDER } from './rules.js';
import { findDuplicates } from './duplicates.js';
import { buildPayload, renderQR, parsePayload, CameraScanner } from './qr.js';
import { getPosition, formatCoords } from './geo.js';
import { initOffline } from './offline.js';

// ─────────────────────────────────────────────────────────────
// BOOTSTRAP
// ─────────────────────────────────────────────────────────────

let identity = null;         // { keyPair, publicJwk, fingerprint }
let activeFilter = 'all';    // dashboard filter state

async function boot() {
  try {
    await initOffline();
    identity = await loadOrCreateIdentity();
    await renderDashboard();
    wireUI();
  } catch (err) {
    console.error('Boot error:', err);
    toast('Failed to start. Try refreshing.', 'error');
  } finally {
    // Hide loading overlay
    const overlay = document.getElementById('loading-overlay');
    overlay.classList.add('fade-out');
    setTimeout(() => overlay.remove(), 350);
  }
}

async function loadOrCreateIdentity() {
  const stored = await db.getIdentity();
  if (stored) return stored;

  const keyPair   = await generateKeyPair();
  const publicJwk = await exportPublicKey(keyPair.publicKey);
  const hash      = await hashObject(publicJwk);
  const fp        = fingerprint(hash);
  const ident     = { keyPair, publicJwk, fingerprint: fp };
  await db.saveIdentity(ident);
  return ident;
}

// ─────────────────────────────────────────────────────────────
// ARSHIYA — TOAST SYSTEM
// ─────────────────────────────────────────────────────────────

function toast(message, type = 'success', duration = 3500) {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.classList.add('fade-out');
    setTimeout(() => el.remove(), 280);
  }, duration);
}

// ─────────────────────────────────────────────────────────────
// ARSHIYA — UI WIRING
// ─────────────────────────────────────────────────────────────

function wireUI() {
  // ── Tab switching ──
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // ── Identity modal ──
  document.getElementById('btn-identity').addEventListener('click', openIdentityModal);
  document.getElementById('btn-close-identity').addEventListener('click', closeIdentityModal);
  document.getElementById('modal-identity-backdrop').addEventListener('click', closeIdentityModal);

  // ── Report form ──
  document.getElementById('report-form').addEventListener('submit', onReportSubmit);
  document.getElementById('f-description').addEventListener('input', e => {
    document.getElementById('desc-count').textContent = e.target.value.length;
  });
  document.getElementById('btn-gps').addEventListener('click', onGPS);
  document.getElementById('btn-new-report').addEventListener('click', resetReportForm);
  document.getElementById('btn-goto-dashboard').addEventListener('click', () => switchTab('dashboard'));

  // ── Scan ──
  document.getElementById('btn-start-scan').addEventListener('click', startCamera);
  document.getElementById('btn-stop-scan').addEventListener('click', stopCamera);
  document.getElementById('btn-paste-verify').addEventListener('click', onPasteVerify);

  // ── Audit ──
  document.getElementById('btn-verify-chain').addEventListener('click', onVerifyChain);

  // ── Detail panel ──
  document.getElementById('btn-close-detail').addEventListener('click', closeDetailPanel);
  document.getElementById('panel-backdrop').addEventListener('click', closeDetailPanel);

  // ── Filter bar ──
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('filter-btn--active'));
      btn.classList.add('filter-btn--active');
      activeFilter = btn.dataset.filter;
      renderDashboard();
    });
  });
}

function switchTab(tab) {
  document.querySelectorAll('.tab').forEach(t => {
    t.classList.toggle('tab--active', t.dataset.tab === tab);
    t.setAttribute('aria-selected', t.dataset.tab === tab);
  });
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
  const panel = document.getElementById(`tab-${tab}`);
  panel.classList.remove('hidden');
  if (tab === 'audit') renderAuditLog();
  if (tab === 'dashboard') renderDashboard();
}

// ─────────────────────────────────────────────────────────────
// ARSHIYA — DASHBOARD
// ─────────────────────────────────────────────────────────────

async function renderDashboard() {
  const all = await db.getIncidents();
  all.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  // Stats (always from full set)
  document.getElementById('stat-total').textContent    = all.length;
  document.getElementById('stat-critical').textContent = all.filter(i => i.priority === 'Critical').length;
  document.getElementById('stat-pending').textContent  = all.filter(i => i.status === 'Pending').length;
  document.getElementById('stat-resolved').textContent = all.filter(i => i.status === 'Resolved').length;

  // Filtered list
  const incidents = activeFilter === 'all' ? all : all.filter(i => i.status === activeFilter);
  const list = document.getElementById('incident-list');

  if (incidents.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <p class="empty-state__icon">${activeFilter === 'all' ? '📭' : '🔍'}</p>
        <p>${activeFilter === 'all' ? 'No incidents yet.' : `No ${activeFilter} incidents.`}</p>
        <p class="empty-state__sub">${activeFilter === 'all' ? 'Create a report or scan a QR code from another device.' : 'Try a different filter.'}</p>
      </div>`;
    return;
  }

  list.innerHTML = incidents.map(renderIncidentCard).join('');
  list.querySelectorAll('.incident-card').forEach(card => {
    card.addEventListener('click', () => openDetailPanel(card.dataset.id));
  });
}

function renderIncidentCard(inc) {
  const statusIndex = STATUS_ORDER.indexOf(inc.status);
  const steps = STATUS_ORDER.map((s, i) => {
    const cls = i < statusIndex ? 'status-step--done' : i === statusIndex ? 'status-step--active' : '';
    return `<div class="status-step ${cls}" title="${s}"></div>`;
  }).join('');

  const labels = STATUS_ORDER.map((s, i) => {
    const cls = i < statusIndex ? 'status-label--done' : i === statusIndex ? 'status-label--active' : '';
    return `<span class="status-label ${cls}">${s.split(' ')[0]}</span>`;
  }).join('');

  const time = new Date(inc.createdAt);
  const timeStr = time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateStr = time.toLocaleDateString([], { month: 'short', day: 'numeric' });

  return `
    <div class="incident-card" data-id="${inc.incidentId}" role="button" tabindex="0">
      <div class="incident-card__header">
        <span class="incident-card__id">${inc.incidentId}</span>
        <span class="incident-card__title">${escHtml(inc.title)}</span>
        <span class="badge badge--${inc.priority.toLowerCase()}">${inc.priority}</span>
      </div>
      <div class="incident-card__meta">
        ${escHtml(inc.category)} · ${escHtml(inc.location)} · ${dateStr} ${timeStr}
      </div>
      <div class="status-bar">${steps}</div>
      <div class="status-labels">${labels}</div>
    </div>`;
}

// ─────────────────────────────────────────────────────────────
// ARSHIYA — INCIDENT DETAIL PANEL
// ─────────────────────────────────────────────────────────────

async function openDetailPanel(incidentId) {
  const inc = await db.getIncident(incidentId);
  if (!inc) return;

  document.getElementById('detail-title').textContent = inc.title;
  document.getElementById('detail-body').innerHTML = renderDetailBody(inc);
  document.getElementById('panel-detail').classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  // Wire status buttons
  document.querySelectorAll('.btn-status-update').forEach(btn => {
    btn.addEventListener('click', () => updateStatus(inc, btn.dataset.to));
  });

  // Wire status QR button
  document.getElementById('btn-detail-qr')?.addEventListener('click', () => generateStatusQR(inc));
}

function closeDetailPanel() {
  document.getElementById('panel-detail').classList.add('hidden');
  document.body.style.overflow = '';
}

function renderDetailBody(inc) {
  const statusIndex = STATUS_ORDER.indexOf(inc.status);
  const nextStatuses = STATUS_ORDER.slice(statusIndex + 1);

  const statusButtons = nextStatuses.length
    ? nextStatuses.map(s =>
        `<button class="btn btn--ghost btn--sm btn-status-update" data-to="${s}">→ ${s}</button>`
      ).join('')
    : `<span style="color:var(--green);font-size:14px">✓ Resolved</span>`;

  const timeline = inc.timeline || [{ status: inc.status, at: inc.createdAt }];
  const timelineHtml = timeline.map((t, i) => {
    const isLast = i === timeline.length - 1;
    const dotClass = t.status === 'Resolved' ? 'timeline-dot--resolved'
                   : t.status === 'Pending'  ? 'timeline-dot--pending' : '';
    return `
      <div class="timeline-item">
        <div class="timeline-dot ${dotClass}"></div>
        <div class="timeline-content">
          <strong>${t.status}</strong>
          <time>${new Date(t.at).toLocaleString()}</time>
        </div>
      </div>`;
  }).join('');

  return `
    <div class="detail-field">
      <span class="detail-field__label">ID</span>
      <span class="detail-field__value"><code>${inc.incidentId}</code></span>
    </div>
    <div class="detail-field">
      <span class="detail-field__label">Category</span>
      <span class="detail-field__value">${escHtml(inc.category)}</span>
    </div>
    <div class="detail-field">
      <span class="detail-field__label">Priority</span>
      <span class="detail-field__value">
        <span class="badge badge--${inc.priority.toLowerCase()}">${inc.priority}</span>
      </span>
    </div>
    <div class="detail-field">
      <span class="detail-field__label">Location</span>
      <span class="detail-field__value">${escHtml(inc.location)}</span>
    </div>
    ${inc.description ? `
    <div class="detail-field">
      <span class="detail-field__label">Details</span>
      <span class="detail-field__value">${escHtml(inc.description)}</span>
    </div>` : ''}
    <div class="detail-field">
      <span class="detail-field__label">Reporter</span>
      <span class="detail-field__value"><code style="font-size:12px">${inc.reporter}</code></span>
    </div>
    <div class="detail-field">
      <span class="detail-field__label">Reported</span>
      <span class="detail-field__value">${new Date(inc.createdAt).toLocaleString()}</span>
    </div>

    <hr style="border-color:var(--border)">

    <span class="section-label">Update Status</span>
    <div class="status-actions">${statusButtons}</div>

    <hr style="border-color:var(--border)">

    <span class="section-label">Timeline</span>
    <div class="timeline">${timelineHtml}</div>

    <hr style="border-color:var(--border)">

    <button id="btn-detail-qr" class="btn btn--ghost btn--sm">📤 Generate Status QR</button>
    <div id="detail-qr-container"></div>`;
}

// ─────────────────────────────────────────────────────────────
// ARSHIYA — IDENTITY MODAL
// ─────────────────────────────────────────────────────────────

function openIdentityModal() {
  document.getElementById('identity-fingerprint').textContent = identity.fingerprint;
  const qrContainer = document.getElementById('identity-qr');
  qrContainer.innerHTML = '';
  const payload = buildPayload('identity', { publicKey: identity.publicJwk, fingerprint: identity.fingerprint });
  renderQR(qrContainer, JSON.stringify(payload));
  document.getElementById('modal-identity').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeIdentityModal() {
  document.getElementById('modal-identity').classList.add('hidden');
  document.body.style.overflow = '';
}

// ─────────────────────────────────────────────────────────────
// ARSHIYA — AUDIT LOG
// ─────────────────────────────────────────────────────────────

async function renderAuditLog() {
  const entries = await db.getAuditLog();
  const list = document.getElementById('audit-list');

  if (entries.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <p class="empty-state__icon">🔗</p>
        <p>No audit entries yet.</p>
      </div>`;
    return;
  }

  list.innerHTML = entries.slice().reverse().map(e => `
    <div class="audit-entry">
      <span class="audit-entry__action">${e.action}</span>
      <span class="audit-entry__time">${new Date(e.timestamp).toLocaleString()}</span>
      <div class="audit-entry__actor">by ${e.actor}</div>
      <div class="audit-entry__hash">prev: ${e.prevHash.slice(0, 20)}…</div>
    </div>`).join('');
}

async function onVerifyChain() {
  const btn = document.getElementById('btn-verify-chain');
  btn.disabled = true;
  btn.textContent = 'Verifying…';

  // Build roster map: fingerprint → publicJwk for signature verification
  const roster    = await db.getRoster();
  const rosterMap = Object.fromEntries(roster.map(r => [r.fingerprint, r.publicKey]));

  const result  = await verifyChain(rosterMap);
  const statusEl = document.getElementById('chain-status');
  statusEl.className = `alert ${result.valid ? 'alert--success' : 'alert--error'}`;
  statusEl.textContent = result.valid
    ? '✓ Chain intact — no entries have been modified or deleted.'
    : `✗ ${result.reason ?? `Chain broken at entry ${result.brokenAt}`}`;
  statusEl.classList.remove('hidden');

  btn.disabled = false;
  btn.textContent = '🔍 Verify Chain';
  setTimeout(() => statusEl.classList.add('hidden'), 6000);
}

// ─────────────────────────────────────────────────────────────
// ARSHIYA — GPS + FORM HELPERS
// ─────────────────────────────────────────────────────────────

async function onGPS() {
  const btn = document.getElementById('btn-gps');
  const statusEl = document.getElementById('gps-status');
  btn.disabled = true;
  btn.textContent = '…';
  statusEl.textContent = 'Getting location…';

  const pos = await getPosition();
  if (pos) {
    document.getElementById('f-location').value = formatCoords(pos);
    document.getElementById('f-location').dataset.geo = JSON.stringify({ lat: pos.lat, lon: pos.lon });
    statusEl.textContent = `±${pos.accuracy} m`;
    toast(`GPS: ±${pos.accuracy} m accuracy`, 'success');
  } else {
    statusEl.textContent = 'GPS unavailable';
    toast('GPS unavailable — enter location manually.', 'warning');
  }
  btn.disabled = false;
  btn.textContent = '📍 GPS';
}

function resetReportForm() {
  document.getElementById('report-form').reset();
  document.getElementById('desc-count').textContent = '0';
  document.getElementById('f-location').dataset.geo = '';
  document.getElementById('gps-status').textContent = '';
  document.getElementById('duplicate-warning').classList.add('hidden');
  document.getElementById('report-qr-output').classList.add('hidden');
  document.getElementById('report-form').classList.remove('hidden');
}

// ─────────────────────────────────────────────────────────────
// YUVRAJ — REPORT SUBMIT
// ─────────────────────────────────────────────────────────────

async function onReportSubmit(e) {
  e.preventDefault();

  // Loading state
  const submitBtn = document.getElementById('btn-submit-report');
  document.getElementById('btn-submit-text').classList.add('hidden');
  document.getElementById('btn-submit-loading').classList.remove('hidden');
  submitBtn.disabled = true;

  try {
    const geoRaw = document.getElementById('f-location').dataset.geo;
    const incident = {
      incidentId:  `INC_${Date.now()}`,
      category:    document.getElementById('f-category').value,
      priority:    document.getElementById('f-priority').value,
      location:    document.getElementById('f-location').value,
      geo:         geoRaw ? JSON.parse(geoRaw) : null,
      title:       document.getElementById('f-title').value.trim(),
      description: document.getElementById('f-description').value.slice(0, 280),
      status:      'Pending',
      reporter:    identity.fingerprint,
      createdAt:   new Date().toISOString(),
      timeline:    [{ status: 'Pending', at: new Date().toISOString() }],
    };

    // Duplicate check
    const existing = await db.getIncidents();
    const dupes = findDuplicates(incident, existing);
    if (dupes.length > 0) {
      const warn = document.getElementById('duplicate-warning');
      warn.textContent = `⚠ Possible duplicate: ${dupes[0].reasons.join(' · ')} (${Math.round(dupes[0].score * 100)}% match with ${dupes[0].id})`;
      warn.classList.remove('hidden');
    }

    const payload   = buildPayload('incident', { incident });
    const signature = await signData(identity.keyPair, payload);
    const signed    = { ...payload, signature, signerKey: identity.publicJwk };

    await db.saveIncident(incident);
    await appendAudit(identity, 'INCIDENT_CREATED', { incidentId: incident.incidentId });

    // Show QR
    document.getElementById('report-form').classList.add('hidden');
    const qrOutput = document.getElementById('report-qr-output');
    qrOutput.classList.remove('hidden');
    renderQR(document.getElementById('report-qr-canvas'), JSON.stringify(signed));

    await renderDashboard();
    toast(`Report ${incident.incidentId} created and signed`, 'success');
  } catch (err) {
    console.error(err);
    toast('Failed to create report. Try again.', 'error');
  } finally {
    document.getElementById('btn-submit-text').classList.remove('hidden');
    document.getElementById('btn-submit-loading').classList.add('hidden');
    submitBtn.disabled = false;
  }
}

// ─────────────────────────────────────────────────────────────
// YUVRAJ — HANDLE SCAN
// ─────────────────────────────────────────────────────────────

async function handleScan(payload) {
  const result = document.getElementById('scan-result');
  result.className = 'scan-result';
  result.classList.remove('hidden');

  if (!payload) {
    result.classList.add('alert', 'alert--error');
    result.textContent = '✗ Not a valid DeadDrop QR code.';
    return;
  }

  const { type } = payload;

  if (type === 'deaddrop.identity') {
    await db.addToRoster({ fingerprint: payload.fingerprint, publicKey: payload.publicKey, addedAt: new Date().toISOString() });
    result.classList.add('alert', 'alert--success');
    result.textContent = `✓ Identity added: ${payload.fingerprint}`;
    toast('Identity added to roster', 'success');

  } else if (type === 'deaddrop.incident') {
    const { incident, signature, signerKey } = payload;
    const valid = await verifyData(signerKey, { type, version: payload.version, incident, ts: payload.ts }, signature);
    if (!valid) {
      result.classList.add('alert', 'alert--error');
      result.textContent = '✗ Signature invalid — this report may have been tampered with.';
      toast('Invalid signature — report rejected', 'error');
      return;
    }
    const existing = await db.getIncidents();
    if (existing.find(e => e.incidentId === incident.incidentId)) {
      result.classList.add('alert', 'alert--warning');
      result.textContent = `⚠ Already have incident ${incident.incidentId}.`;
      return;
    }

    // Duplicate check on import
    const dupes = findDuplicates(incident, existing);
    await db.saveIncident(incident);
    await appendAudit(identity, 'INCIDENT_RECEIVED', { incidentId: incident.incidentId, from: incident.reporter });
    await renderDashboard();

    if (dupes.length > 0) {
      result.classList.add('alert', 'alert--warning');
      result.textContent = `✓ Imported ${incident.incidentId} — possible duplicate: ${dupes[0].reasons.join(', ')}`;
      toast(`Imported — possible duplicate of ${dupes[0].id}`, 'warning');
    } else {
      result.classList.add('alert', 'alert--success');
      result.textContent = `✓ Incident ${incident.incidentId} imported and signature verified.`;
      toast(`Incident ${incident.incidentId} imported`, 'success');
    }

  } else if (type === 'deaddrop.status') {
    const { incidentId, newStatus, reportHash, signature, signerKey } = payload;
    const valid = await verifyData(signerKey, { type, version: payload.version, incidentId, newStatus, reportHash, ts: payload.ts }, signature);
    if (!valid) {
      result.classList.add('alert', 'alert--error');
      result.textContent = '✗ Status update signature invalid.';
      toast('Status update rejected — invalid signature', 'error');
      return;
    }
    const inc = await db.getIncident(incidentId);
    if (!inc) {
      result.classList.add('alert', 'alert--error');
      result.textContent = `✗ Incident ${incidentId} not found on this device.`;
      return;
    }
    if (!canTransition(inc.status, newStatus)) {
      result.classList.add('alert', 'alert--warning');
      result.textContent = `⚠ Rejected: cannot move from "${inc.status}" to "${newStatus}". Possible replay attack.`;
      toast('Status update rejected — out of order', 'warning');
      return;
    }
    inc.status = newStatus;
    inc.timeline = [...(inc.timeline || []), { status: newStatus, at: new Date().toISOString() }];
    await db.saveIncident(inc);
    await appendAudit(identity, 'STATUS_UPDATED', { incidentId, to: newStatus });
    await renderDashboard();
    result.classList.add('alert', 'alert--success');
    result.textContent = `✓ ${incidentId} updated to "${newStatus}".`;
    toast(`${incidentId} → ${newStatus}`, 'success');

  } else {
    result.classList.add('alert', 'alert--error');
    result.textContent = `✗ Unknown message type: ${type}`;
  }
}

// ─────────────────────────────────────────────────────────────
// YUVRAJ — STATUS UPDATE + STATUS QR
// ─────────────────────────────────────────────────────────────

async function updateStatus(inc, to) {
  if (!canTransition(inc.status, to)) {
    toast(`Cannot move from ${inc.status} to ${to}`, 'error');
    return;
  }
  const from = inc.status;
  inc.status = to;
  inc.timeline = [...(inc.timeline || []), { status: to, at: new Date().toISOString() }];
  await db.saveIncident(inc);
  await appendAudit(identity, 'STATUS_UPDATED', { incidentId: inc.incidentId, from, to });
  await openDetailPanel(inc.incidentId);
  await renderDashboard();
  toast(`${inc.incidentId} → ${to}`, 'success');
}

async function generateStatusQR(inc) {
  const reportHash = await hashObject(inc);
  const payload    = buildPayload('status', { incidentId: inc.incidentId, newStatus: inc.status, reportHash });
  const signature  = await signData(identity.keyPair, payload);
  const signed     = { ...payload, signature, signerKey: identity.publicJwk };

  const container = document.getElementById('detail-qr-container');
  container.innerHTML = '';
  const div = document.createElement('div');
  div.className = 'qr-output';
  div.style.marginTop = '0';
  div.innerHTML = `
    <div class="qr-output__header">
      <h3>Status QR — ${inc.status}</h3>
      <p>Scan this on another device to update the status of ${inc.incidentId}.</p>
    </div>`;
  const canvas = document.createElement('div');
  canvas.className = 'qr-canvas';
  renderQR(canvas, JSON.stringify(signed));
  div.appendChild(canvas);
  container.appendChild(div);
}

// ─────────────────────────────────────────────────────────────
// CAMERA SCAN  (html5-qrcode via CameraScanner class)
// ─────────────────────────────────────────────────────────────

let scanner = null;

async function startCamera() {
  const placeholder = document.getElementById('camera-placeholder');
  try {
    // html5-qrcode replaces the container contents — clear our placeholder
    placeholder?.classList.add('hidden');
    document.getElementById('btn-start-scan').classList.add('hidden');
    document.getElementById('btn-stop-scan').classList.remove('hidden');

    scanner = new CameraScanner('camera-container', async (payload) => {
      await stopCamera();
      await handleScan(payload);
    });

    await scanner.start();
  } catch (err) {
    placeholder?.classList.remove('hidden');
    document.getElementById('btn-start-scan').classList.remove('hidden');
    document.getElementById('btn-stop-scan').classList.add('hidden');
    toast('Camera access denied. Use the paste box below.', 'error');
    const result = document.getElementById('scan-result');
    result.className = 'scan-result alert alert--error';
    result.textContent = err.message || 'Camera access denied. Use the paste box below.';
    result.classList.remove('hidden');
  }
}

async function stopCamera() {
  if (scanner) {
    await scanner.stop();
    scanner = null;
  }
  const placeholder = document.getElementById('camera-placeholder');
  if (placeholder) placeholder.classList.remove('hidden');
  document.getElementById('btn-start-scan').classList.remove('hidden');
  document.getElementById('btn-stop-scan').classList.add('hidden');
}

function onPasteVerify() {
  const raw = document.getElementById('paste-input').value.trim();
  if (!raw) { toast('Paste a QR payload first', 'warning'); return; }
  handleScan(parsePayload(raw));
}

// ─────────────────────────────────────────────────────────────
// UTILITY
// ─────────────────────────────────────────────────────────────

function escHtml(str) {
  return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ─────────────────────────────────────────────────────────────
// START
// ─────────────────────────────────────────────────────────────
boot();
