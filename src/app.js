// Owners: Arshiya (UI wiring, rendering) + Yuvraj (protocol functions: handleScan, buildIncident, updateStatus, generateIdentityQR)
// Keep these two concerns in separate sections below.

import { generateKeyPair, exportPublicKey, signData, verifyData, hashObject, fingerprint } from './crypto.js';
import { db } from './db.js';
import { appendAudit, verifyChain } from './audit.js';
import { canTransition, STATUS_ORDER } from './rules.js';
import { findDuplicates } from './duplicates.js';
import { buildPayload, renderQR, parsePayload, scanFrame } from './qr.js';
import { getPosition, formatCoords } from './geo.js';
import { initOffline } from './offline.js';

// ─────────────────────────────────────────────────────────────
// BOOTSTRAP
// ─────────────────────────────────────────────────────────────

let identity = null; // { keyPair, publicJwk, fingerprint }

async function boot() {
  await initOffline();
  identity = await loadOrCreateIdentity();
  await renderDashboard();
  wireUI();
}

async function loadOrCreateIdentity() {
  let stored = await db.getIdentity();
  if (stored) {
    return stored;
  }
  const keyPair = await generateKeyPair();
  const publicJwk = await exportPublicKey(keyPair.publicKey);
  const hash = await hashObject(publicJwk);
  const fp = fingerprint(hash);
  const ident = { keyPair, publicJwk, fingerprint: fp };
  await db.saveIdentity(ident);
  return ident;
}

// ─────────────────────────────────────────────────────────────
// ARSHIYA — UI WIRING & RENDERING
// ─────────────────────────────────────────────────────────────

function wireUI() {
  // Tab switching
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('tab--active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
      btn.classList.add('tab--active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.remove('hidden');
      if (btn.dataset.tab === 'audit') renderAuditLog();
    });
  });

  // Identity modal
  document.getElementById('btn-identity').addEventListener('click', openIdentityModal);
  document.getElementById('btn-close-identity').addEventListener('click', () =>
    document.getElementById('modal-identity').classList.add('hidden'));

  // Report form
  document.getElementById('report-form').addEventListener('submit', onReportSubmit);
  document.getElementById('f-description').addEventListener('input', (e) => {
    document.getElementById('desc-count').textContent = e.target.value.length;
  });
  document.getElementById('btn-gps').addEventListener('click', onGPS);
  document.getElementById('btn-new-report').addEventListener('click', resetReportForm);

  // Scan tab
  document.getElementById('btn-start-scan').addEventListener('click', startCamera);
  document.getElementById('btn-stop-scan').addEventListener('click', stopCamera);
  document.getElementById('btn-paste-verify').addEventListener('click', onPasteVerify);

  // Audit
  document.getElementById('btn-verify-chain').addEventListener('click', onVerifyChain);

  // Detail panel
  document.getElementById('btn-close-detail').addEventListener('click', () =>
    document.getElementById('panel-detail').classList.add('hidden'));
}

async function renderDashboard() {
  const incidents = await db.getIncidents();
  incidents.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  document.getElementById('stat-total').textContent    = incidents.length;
  document.getElementById('stat-critical').textContent = incidents.filter(i => i.priority === 'Critical').length;
  document.getElementById('stat-pending').textContent  = incidents.filter(i => i.status === 'Pending').length;
  document.getElementById('stat-resolved').textContent = incidents.filter(i => i.status === 'Resolved').length;

  const list = document.getElementById('incident-list');
  if (incidents.length === 0) {
    list.innerHTML = '<p class="empty-state">No incidents yet. Create one or scan a QR code.</p>';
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

  return `
    <div class="incident-card" data-id="${inc.incidentId}">
      <div class="incident-card__header">
        <span class="incident-card__id">${inc.incidentId}</span>
        <span class="incident-card__title">${inc.title}</span>
        <span class="badge badge--${inc.priority.toLowerCase()}">${inc.priority}</span>
      </div>
      <div class="incident-card__meta">${inc.category} · ${inc.location} · ${new Date(inc.createdAt).toLocaleTimeString()}</div>
      <div class="status-bar">${steps}</div>
    </div>`;
}

async function openDetailPanel(incidentId) {
  const inc = await db.getIncident(incidentId);
  if (!inc) return;
  document.getElementById('detail-title').textContent = inc.title;
  document.getElementById('detail-body').innerHTML = renderDetailBody(inc);
  document.getElementById('panel-detail').classList.remove('hidden');

  // Wire status update buttons
  document.querySelectorAll('.btn-status-update').forEach(btn => {
    btn.addEventListener('click', () => updateStatus(inc, btn.dataset.to));
  });

  // Wire QR button
  document.getElementById('btn-detail-qr')?.addEventListener('click', () => {
    generateStatusQR(inc);
  });
}

function renderDetailBody(inc) {
  const nextStatuses = STATUS_ORDER.filter((_, i) => i > STATUS_ORDER.indexOf(inc.status));
  const statusButtons = nextStatuses.map(s =>
    `<button class="btn btn--ghost btn--sm btn-status-update" data-to="${s}">→ ${s}</button>`
  ).join(' ');

  const timelineItems = (inc.timeline || [{ status: inc.status, at: inc.createdAt }]).map(t => `
    <div class="timeline-item">
      <div class="timeline-dot"></div>
      <div class="timeline-content">
        <strong>${t.status}</strong>
        <time>${new Date(t.at).toLocaleString()}</time>
      </div>
    </div>`).join('');

  return `
    <p><strong>Category:</strong> ${inc.category}</p>
    <p><strong>Location:</strong> ${inc.location}</p>
    <p><strong>Priority:</strong> ${inc.priority}</p>
    <p><strong>Description:</strong> ${inc.description || '—'}</p>
    <p><strong>Reporter:</strong> <code>${inc.reporter}</code></p>
    <hr style="border-color:var(--border);margin:16px 0">
    <p><strong>Status</strong></p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">${statusButtons || '<em>Resolved</em>'}</div>
    <p><strong>Timeline</strong></p>
    <div class="timeline">${timelineItems}</div>
    <hr style="border-color:var(--border);margin:16px 0">
    <button id="btn-detail-qr" class="btn btn--primary btn--sm">Generate Status QR</button>`;
}

function openIdentityModal() {
  const modal = document.getElementById('modal-identity');
  document.getElementById('identity-fingerprint').textContent = identity.fingerprint;
  const qrContainer = document.getElementById('identity-qr');
  const payload = buildPayload('identity', { publicKey: identity.publicJwk, fingerprint: identity.fingerprint });
  renderQR(qrContainer, JSON.stringify(payload));
  modal.classList.remove('hidden');
}

async function renderAuditLog() {
  const entries = await db.getAuditLog();
  const list = document.getElementById('audit-list');
  if (entries.length === 0) {
    list.innerHTML = '<p class="empty-state">No audit entries yet.</p>';
    return;
  }
  list.innerHTML = entries.slice().reverse().map(e => `
    <div class="audit-entry">
      <strong>${e.action}</strong> · <span style="font-size:14px;color:var(--text-muted)">${new Date(e.timestamp).toLocaleString()}</span>
      <div class="audit-entry__hash">prev: ${e.prevHash.slice(0, 16)}…</div>
    </div>`).join('');
}

async function onVerifyChain() {
  const result = await verifyChain({});
  const btn = document.getElementById('btn-verify-chain');
  btn.textContent = result.valid ? '✓ Chain valid' : `✗ Broken at entry ${result.brokenAt}`;
  btn.style.color = result.valid ? 'var(--green)' : 'var(--red)';
  setTimeout(() => { btn.textContent = 'Verify Chain'; btn.style.color = ''; }, 3000);
}

async function onGPS() {
  const btn = document.getElementById('btn-gps');
  const statusEl = document.getElementById('gps-status');
  btn.textContent = '📍 Getting…';
  const pos = await getPosition();
  if (pos) {
    document.getElementById('f-location').value = formatCoords(pos);
    document.getElementById('f-location').dataset.geo = JSON.stringify({ lat: pos.lat, lon: pos.lon });
    statusEl.textContent = `±${pos.accuracy} m`;
  } else {
    statusEl.textContent = 'GPS unavailable';
  }
  btn.textContent = '📍 Use GPS';
}

function resetReportForm() {
  document.getElementById('report-form').reset();
  document.getElementById('desc-count').textContent = '0';
  document.getElementById('report-qr-output').classList.add('hidden');
  document.getElementById('report-form').classList.remove('hidden');
  document.getElementById('duplicate-warning').classList.add('hidden');
}

// ─────────────────────────────────────────────────────────────
// YUVRAJ — PROTOCOL FUNCTIONS
// ─────────────────────────────────────────────────────────────

/** Build, sign, store and show QR for a new incident. */
async function onReportSubmit(e) {
  e.preventDefault();
  const geoRaw = document.getElementById('f-location').dataset.geo;
  const incident = {
    incidentId: `INC_${Date.now()}`,
    category:    document.getElementById('f-category').value,
    priority:    document.getElementById('f-priority').value,
    location:    document.getElementById('f-location').value,
    geo:         geoRaw ? JSON.parse(geoRaw) : null,
    title:       document.getElementById('f-title').value,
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
    warn.textContent = `Possible duplicate: ${dupes[0].reasons.join(' · ')} (${Math.round(dupes[0].score * 100)}% match)`;
    warn.classList.remove('hidden');
    // Don't block — just warn. User can still submit.
  }

  const payload = buildPayload('incident', { incident });
  const signature = await signData(identity.keyPair, payload);
  const signed = { ...payload, signature, signerKey: identity.publicJwk };

  await db.saveIncident(incident);
  await appendAudit(identity, 'INCIDENT_CREATED', { incidentId: incident.incidentId });

  // Show QR
  document.getElementById('report-form').classList.add('hidden');
  const qrOutput = document.getElementById('report-qr-output');
  qrOutput.classList.remove('hidden');
  renderQR(document.getElementById('report-qr-canvas'), JSON.stringify(signed));

  await renderDashboard();
}

/** Handle any incoming scanned/pasted payload. */
async function handleScan(payload) {
  const result = document.getElementById('scan-result');
  result.className = 'scan-result';

  if (!payload) {
    result.classList.add('alert', 'alert--error');
    result.textContent = 'Not a valid DeadDrop QR code.';
    result.classList.remove('hidden');
    return;
  }

  const { type } = payload;

  if (type === 'deaddrop.identity') {
    await db.addToRoster({ fingerprint: payload.fingerprint, publicKey: payload.publicKey, addedAt: new Date().toISOString() });
    result.classList.add('alert', 'alert--success');
    result.textContent = `✓ Identity added: ${payload.fingerprint}`;

  } else if (type === 'deaddrop.incident') {
    const { incident, signature, signerKey } = payload;
    const valid = await verifyData(signerKey, { type, version: payload.version, incident, ts: payload.ts }, signature);
    if (!valid) {
      result.classList.add('alert', 'alert--error');
      result.textContent = '✗ Signature invalid — this report may have been tampered with.';
      result.classList.remove('hidden');
      return;
    }
    // Duplicate check
    const existing = await db.getIncidents();
    if (existing.find(e => e.incidentId === incident.incidentId)) {
      result.classList.add('alert', 'alert--warning');
      result.textContent = `Already have incident ${incident.incidentId}.`;
      result.classList.remove('hidden');
      return;
    }
    await db.saveIncident(incident);
    await appendAudit(identity, 'INCIDENT_RECEIVED', { incidentId: incident.incidentId, from: incident.reporter });
    result.classList.add('alert', 'alert--success');
    result.textContent = `✓ Incident ${incident.incidentId} imported and verified.`;
    await renderDashboard();

  } else if (type === 'deaddrop.status') {
    const { incidentId, newStatus, reportHash, signature, signerKey } = payload;
    const valid = await verifyData(signerKey, { type, version: payload.version, incidentId, newStatus, reportHash, ts: payload.ts }, signature);
    if (!valid) {
      result.classList.add('alert', 'alert--error');
      result.textContent = '✗ Status update signature invalid.';
      result.classList.remove('hidden');
      return;
    }
    const inc = await db.getIncident(incidentId);
    if (!inc) {
      result.classList.add('alert', 'alert--error');
      result.textContent = `Incident ${incidentId} not found.`;
      result.classList.remove('hidden');
      return;
    }
    if (!canTransition(inc.status, newStatus)) {
      result.classList.add('alert', 'alert--warning');
      result.textContent = `Rejected: cannot move from ${inc.status} to ${newStatus}.`;
      result.classList.remove('hidden');
      return;
    }
    inc.status = newStatus;
    inc.timeline = [...(inc.timeline || []), { status: newStatus, at: new Date().toISOString() }];
    await db.saveIncident(inc);
    await appendAudit(identity, 'STATUS_UPDATED', { incidentId, from: inc.status, to: newStatus });
    result.classList.add('alert', 'alert--success');
    result.textContent = `✓ Status updated to ${newStatus}.`;
    await renderDashboard();
  }

  result.classList.remove('hidden');
}

/** Generate a signed status-update QR for an incident. */
async function generateStatusQR(inc) {
  const reportHash = await hashObject(inc);
  const payload = buildPayload('status', {
    incidentId: inc.incidentId,
    newStatus: inc.status,
    reportHash,
  });
  const signature = await signData(identity.keyPair, payload);
  const signed = { ...payload, signature, signerKey: identity.publicJwk };

  const container = document.getElementById('detail-body');
  const existing = container.querySelector('.qr-output');
  if (existing) existing.remove();

  const div = document.createElement('div');
  div.className = 'qr-output';
  div.innerHTML = `<h3>Status QR — ${inc.status}</h3>`;
  renderQR(div, JSON.stringify(signed));
  container.appendChild(div);
}

/** Update status locally and re-render. */
async function updateStatus(inc, to) {
  if (!canTransition(inc.status, to)) return;
  inc.status = to;
  inc.timeline = [...(inc.timeline || []), { status: to, at: new Date().toISOString() }];
  await db.saveIncident(inc);
  await appendAudit(identity, 'STATUS_UPDATED', { incidentId: inc.incidentId, to });
  await openDetailPanel(inc.incidentId);
  await renderDashboard();
}

// ─────────────────────────────────────────────────────────────
// CAMERA SCAN
// ─────────────────────────────────────────────────────────────

let scanInterval = null;
let stream = null;

async function startCamera() {
  const video = document.getElementById('camera-feed');
  const canvas = document.getElementById('scan-canvas');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    video.srcObject = stream;
    document.getElementById('btn-start-scan').classList.add('hidden');
    document.getElementById('btn-stop-scan').classList.remove('hidden');
    scanInterval = setInterval(() => {
      const payload = scanFrame(video, canvas);
      if (payload) {
        stopCamera();
        handleScan(payload);
      }
    }, 300);
  } catch {
    document.getElementById('scan-result').className = 'scan-result alert alert--error';
    document.getElementById('scan-result').textContent = 'Camera access denied. Use the paste box below.';
    document.getElementById('scan-result').classList.remove('hidden');
  }
}

function stopCamera() {
  clearInterval(scanInterval);
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  document.getElementById('btn-start-scan').classList.remove('hidden');
  document.getElementById('btn-stop-scan').classList.add('hidden');
}

function onPasteVerify() {
  const raw = document.getElementById('paste-input').value.trim();
  handleScan(parsePayload(raw));
}

// ─────────────────────────────────────────────────────────────
// START
// ─────────────────────────────────────────────────────────────
boot();
