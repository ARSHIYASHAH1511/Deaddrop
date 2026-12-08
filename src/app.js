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

const $ = (id) => document.getElementById(id);
const icon = (name) => `<svg class="icon"><use href="#i-${name}"/></svg>`;

function wireUI() {
  // ── Navigation ──
  document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  document.querySelectorAll('[data-goto]').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.goto)));

  // ── Identity ──
  document.querySelectorAll('[data-fp]').forEach(el => { el.textContent = identity.fingerprint; });
  document.querySelectorAll('[data-open-identity]').forEach(btn => btn.addEventListener('click', openIdentityModal));
  $('btn-close-identity').addEventListener('click', closeIdentityModal);
  $('modal-identity-backdrop').addEventListener('click', closeIdentityModal);

  // ── Report form + live drop-tag preview ──
  $('report-form').addEventListener('submit', onReportSubmit);
  $('f-description').addEventListener('input', e => { $('desc-count').textContent = e.target.value.length; });
  ['f-title', 'f-location', 'f-priority', 'f-category'].forEach(id => $(id).addEventListener('input', updateTagPreview));
  $('btn-gps').addEventListener('click', onGPS);
  $('btn-new-report').addEventListener('click', resetReportForm);
  $('btn-goto-dashboard').addEventListener('click', () => switchTab('dashboard'));

  // ── Scan ──
  $('btn-start-scan').addEventListener('click', startCamera);
  $('btn-stop-scan').addEventListener('click', stopCamera);
  $('btn-paste-verify').addEventListener('click', onPasteVerify);

  // ── Audit ──
  $('btn-verify-chain').addEventListener('click', onVerifyChain);

  // ── Detail panel ──
  $('btn-close-detail').addEventListener('click', closeDetailPanel);
  $('panel-backdrop').addEventListener('click', closeDetailPanel);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeDetailPanel(); closeIdentityModal(); }
  });

  // ── Board: filters, row clicks (delegated so re-renders keep working) ──
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.toggle('filter-btn--active', b === btn));
      activeFilter = btn.dataset.filter;
      renderDashboard();
    });
  });
  const list = $('incident-list');
  list.addEventListener('click', e => { const row = e.target.closest('.incident'); if (row) openDetailPanel(row.dataset.id); });
  list.addEventListener('keydown', e => {
    const row = e.target.closest('.incident');
    if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openDetailPanel(row.dataset.id); }
  });

  // ── Network state + theme ──
  window.addEventListener('online', renderNetState);
  window.addEventListener('offline', renderNetState);
  renderNetState();
  $('btn-theme').addEventListener('click', toggleTheme);
  renderThemeButton();

  // Ages ("waiting 4 min") go stale; refresh them without re-rendering rows
  setInterval(refreshAges, 30000);
}

function switchTab(tab) {
  document.querySelectorAll('.tab').forEach(t => {
    t.classList.toggle('tab--active', t.dataset.tab === tab);
    t.setAttribute('aria-selected', t.dataset.tab === tab);
  });
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('hidden', p.id !== `tab-${tab}`));
  if (tab === 'audit') renderAuditLog();
  if (tab === 'dashboard') renderDashboard();
  if (tab !== 'scan' && scanner) stopCamera();
  window.scrollTo({ top: 0 });
}

function renderNetState() {
  const online = navigator.onLine;
  document.querySelectorAll('[data-net]').forEach(el => {
    el.classList.toggle('net--offline', !online);
    el.querySelector('.net__label').textContent = el.classList.contains('net--compact')
      ? (online ? 'Online' : 'No network')
      : (online ? 'Network available' : 'No network, working offline');
  });
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('dd-theme', next); } catch { /* private mode: theme just isn't remembered */ }
  renderThemeButton();
}

function renderThemeButton() {
  const light = document.documentElement.dataset.theme === 'light';
  $('btn-theme').querySelector('span').textContent = light ? 'Dark theme' : 'Light theme';
  document.querySelector('meta[name="theme-color"]').content = light ? '#fafafa' : '#141415';
}

// ─────────────────────────────────────────────────────────────
// ARSHIYA — TIME FORMATTING (one format across the app)
// ─────────────────────────────────────────────────────────────

const fmtTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fmtDateTime = (iso) => `${new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${fmtTime(iso)}`;

function minutesSince(iso) { return Math.max(0, Math.floor((Date.now() - new Date(iso)) / 60000)); }
function duration(min) {
  if (min < 1) return 'under 1 min';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
const ESCALATE_MIN = 5; // pending longer than this is shown as late

function ageLabel(inc) {
  const last = (inc.timeline || []).at(-1)?.at || inc.createdAt;
  if (inc.status === 'Pending') {
    const min = minutesSince(inc.createdAt);
    return { text: `waiting ${duration(min)}`, late: min >= ESCALATE_MIN };
  }
  if (inc.status === 'Resolved') return { text: `resolved ${fmtTime(last)}`, late: false };
  return { text: `updated ${duration(minutesSince(last))} ago`, late: false };
}

function refreshAges() {
  if ($('tab-dashboard').classList.contains('hidden')) return;
  renderDashboard();
}

// ─────────────────────────────────────────────────────────────
// ARSHIYA — BOARD
// ─────────────────────────────────────────────────────────────

const shortId = (id) => `#${String(id).slice(-6)}`;

async function renderDashboard() {
  const all = await db.getIncidents();
  all.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const open      = all.filter(i => i.status !== 'Resolved');
  const critical  = open.filter(i => i.priority === 'Critical');
  const high      = open.filter(i => i.priority === 'High');
  const pending   = all.filter(i => i.status === 'Pending');
  const resolved  = all.filter(i => i.status === 'Resolved');
  const oldestPending = pending.reduce((max, i) => Math.max(max, minutesSince(i.createdAt)), 0);

  $('stat-open').textContent      = open.length;
  $('stat-open-note').textContent = all.length ? `of ${all.length} reported` : 'No reports yet';
  $('stat-critical').textContent  = critical.length;
  $('stat-critical-note').textContent = `High priority open: ${high.length}`;
  $('stat-pending').textContent   = pending.length;
  const pendNote = $('stat-pending-note');
  pendNote.textContent = pending.length ? `Oldest waiting ${duration(oldestPending)}` : 'Nothing waiting';
  pendNote.classList.toggle('stat__note--alert', pending.length > 0 && oldestPending >= ESCALATE_MIN);
  $('stat-resolved').textContent  = resolved.length;
  $('stat-resolved-note').textContent = `of ${all.length} reported`;
  $('nav-open').textContent = open.length || '';
  $('board-sub').textContent = `Stored on this device · updated ${fmtTime(new Date().toISOString())}`;

  // Status share: one stacked bar, each colour is one status
  const parts = [['Pending', 's-pending'], ['Acknowledged', 's-ack'], ['In Progress', 's-prog'], ['Resolved', 's-done']]
    .map(([status, cls]) => ({ status, cls, n: all.filter(i => i.status === status).length }));
  $('pipeline-bar').innerHTML = parts.filter(p => p.n).map(p => `<span class="${p.cls}" style="flex-grow:${p.n}" title="${p.status}: ${p.n}"></span>`).join('');
  $('pipeline-legend').innerHTML = parts.map(p =>
    `<span><i class="sw ${p.cls}"></i>${p.status === 'In Progress' ? 'In progress' : p.status} <b>${p.n}</b></span>`).join('');
  document.querySelectorAll('[data-count]').forEach(el => {
    const s = el.dataset.count;
    el.textContent = s === 'all' ? all.length : all.filter(i => i.status === s).length;
  });

  const incidents = activeFilter === 'all' ? all : all.filter(i => i.status === activeFilter);
  const list = $('incident-list');
  if (incidents.length === 0) {
    list.innerHTML = `
      <div class="empty">
        ${icon('inbox')}
        <strong>${activeFilter === 'all' ? 'No incidents yet' : `No ${activeFilter.toLowerCase()} incidents`}</strong>
        <span>${activeFilter === 'all' ? 'Create a report, or scan a QR from another device.' : 'Choose another filter.'}</span>
      </div>`;
    return;
  }
  list.innerHTML = incidents.map(renderIncidentCard).join('');
}

function stepper(status) {
  const at = STATUS_ORDER.indexOf(status);
  const resolved = status === 'Resolved';
  return `<div class="stepper${resolved ? ' stepper--resolved' : ''}" aria-hidden="true">${STATUS_ORDER.map((_, i) =>
    `<i class="${i < at ? 'done' : i === at ? 'now' : ''}"></i>`).join('')}</div>`;
}

function renderIncidentCard(inc) {
  const age = ageLabel(inc);
  const statusText = inc.status === 'In Progress' ? 'In progress' : inc.status;
  return `
    <article class="incident" data-id="${escHtml(inc.incidentId)}" role="button" tabindex="0"
      aria-label="${escHtml(inc.title)}, ${escHtml(inc.priority)} priority, ${escHtml(statusText)}">
      <span class="incident__strip" data-prio="${escHtml(inc.priority)}"></span>
      <div class="incident__main">
        <div class="incident__top">
          <h3 class="incident__title">${escHtml(inc.title)}</h3>
          <span class="prio-tag" data-prio="${escHtml(inc.priority)}">${escHtml(inc.priority)}</span>
        </div>
        <div class="incident__meta">
          <span>${escHtml(inc.category)}</span>
          <span>${escHtml(inc.location)}</span>
          <span class="mono">${escHtml(shortId(inc.incidentId))} · ${fmtTime(inc.createdAt)}</span>
        </div>
      </div>
      <div class="incident__status">
        ${stepper(inc.status)}
        <div class="incident__state"><span>${escHtml(statusText)}</span><span class="age${age.late ? ' age--late' : ''}">${age.text}</span></div>
      </div>
    </article>`;
}

// ─────────────────────────────────────────────────────────────
// ARSHIYA — INCIDENT DETAIL PANEL
// ─────────────────────────────────────────────────────────────

async function openDetailPanel(incidentId) {
  const inc = await db.getIncident(incidentId);
  if (!inc) return;

  $('detail-title').textContent = inc.title;
  $('detail-body').innerHTML = renderDetailBody(inc);
  $('panel-detail').classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  document.querySelectorAll('.btn-status-update').forEach(btn => {
    btn.addEventListener('click', () => updateStatus(inc, btn.dataset.to));
  });
  $('btn-detail-qr')?.addEventListener('click', () => generateStatusQR(inc));
}

function closeDetailPanel() {
  $('panel-detail').classList.add('hidden');
  document.body.style.overflow = '';
}

function renderDetailBody(inc) {
  const statusIndex = STATUS_ORDER.indexOf(inc.status);
  const next = STATUS_ORDER.slice(statusIndex + 1);
  const label = (s) => s === 'In Progress' ? 'In progress' : s;
  const age = ageLabel(inc);

  const actions = next.length
    ? next.map((s, i) => `<button class="btn ${i === 0 ? 'btn--primary' : 'btn--secondary'} btn-status-update" data-to="${s}">
        ${i === 0 ? icon('arrow') : ''}Mark ${label(s).toLowerCase()}</button>`).join('')
    : `<span class="resolved-note">${icon('check')}Resolved</span>`;

  const timeline = inc.timeline || [{ status: inc.status, at: inc.createdAt }];
  const timelineHtml = timeline.map(t => `
    <div class="timeline-item${t.status === 'Resolved' ? ' is-resolved' : ''}">
      <span class="timeline-dot"></span>
      <div class="timeline-content"><strong>${escHtml(label(t.status))}</strong><time>${fmtDateTime(t.at)}</time></div>
    </div>`).join('');

  return `
    <div class="detail-status">
      <div class="detail-status__row"><strong>${escHtml(label(inc.status))}</strong><span class="age${age.late ? ' age--late' : ''}">${age.text}</span></div>
      ${stepper(inc.status)}
    </div>

    <dl class="detail-grid">
      <dt>Priority</dt><dd><span class="prio-tag" data-prio="${escHtml(inc.priority)}">${escHtml(inc.priority)}</span></dd>
      <dt>Category</dt><dd>${escHtml(inc.category)}</dd>
      <dt>Location</dt><dd>${escHtml(inc.location)}</dd>
      ${inc.description ? `<dt>Details</dt><dd>${escHtml(inc.description)}</dd>` : ''}
      <dt>Reported</dt><dd>${fmtDateTime(inc.createdAt)}</dd>
      <dt>Reporter</dt><dd><code>${escHtml(inc.reporter)}</code></dd>
      <dt>ID</dt><dd><code>${escHtml(inc.incidentId)}</code></dd>
    </dl>

    <div>
      <span class="section-label">Update status</span>
      <div class="status-actions">${actions}</div>
    </div>

    <div>
      <span class="section-label">Timeline</span>
      <div class="timeline">${timelineHtml}</div>
    </div>

    <div>
      <button id="btn-detail-qr" class="btn btn--secondary btn--full">${icon('qr')}Share status by QR</button>
      <div id="detail-qr-container"></div>
    </div>`;
}

// ─────────────────────────────────────────────────────────────
// ARSHIYA — IDENTITY MODAL
// ─────────────────────────────────────────────────────────────

function openIdentityModal() {
  $('identity-fingerprint').textContent = identity.fingerprint;
  const qrContainer = $('identity-qr');
  qrContainer.innerHTML = '';
  const payload = buildPayload('identity', { publicKey: identity.publicJwk, fingerprint: identity.fingerprint });
  renderQR(qrContainer, JSON.stringify(payload));
  $('modal-identity').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeIdentityModal() {
  $('modal-identity').classList.add('hidden');
  document.body.style.overflow = '';
}

// ─────────────────────────────────────────────────────────────
// ARSHIYA — AUDIT LOG
// ─────────────────────────────────────────────────────────────

const actionLabel = (a) => String(a).toLowerCase().replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());

async function renderAuditLog() {
  const entries = await db.getAuditLog();
  const list = $('audit-list');

  if (entries.length === 0) {
    list.innerHTML = `<div class="empty">${icon('chain')}<strong>No entries yet</strong><span>Creating, receiving or updating a report adds a signed entry.</span></div>`;
    return;
  }

  const head = `<div class="ledger-row ledger-row--head"><span>#</span><span>Action</span><span>Incident</span><span>Signed by</span><span style="text-align:right">Time</span></div>`;
  list.innerHTML = head + entries.map((e, i) => ({ e, i })).reverse().map(({ e, i }) => `
    <div class="ledger-row">
      <span class="mono seq">${String(i + 1).padStart(2, '0')}</span>
      <span>${escHtml(actionLabel(e.action))}${e.payload?.to ? ` <span class="mono">→ ${escHtml(e.payload.to)}</span>` : ''}</span>
      <span class="mono">${escHtml(e.payload?.incidentId ? shortId(e.payload.incidentId) : '—')}</span>
      <span class="mono" title="prev ${escHtml(e.prevHash)}">${escHtml(e.actor)}</span>
      <time>${fmtDateTime(e.timestamp)}</time>
    </div>`).join('');
}

async function onVerifyChain() {
  const btn = $('btn-verify-chain');
  btn.disabled = true;

  const roster    = await db.getRoster();
  const rosterMap = Object.fromEntries(roster.map(r => [r.fingerprint, r.publicKey]));
  rosterMap[identity.fingerprint] = identity.publicJwk; // this device's own entries are checked too

  const result = await verifyChain(rosterMap);
  const entries = await db.getAuditLog();
  const statusEl = $('chain-status');
  statusEl.innerHTML = result.valid
    ? notice('success', 'check', 'Chain intact', `All ${entries.length} entries match their hash links and signatures.`)
    : notice('error', 'alert', 'Chain broken', result.reason ?? `Problem at entry ${result.brokenAt + 1}`);
  statusEl.classList.remove('hidden');
  btn.disabled = false;
}

function notice(kind, iconName, title, text) {
  return `<div class="notice notice--${kind}">${icon(iconName)}<div><strong>${escHtml(title)}</strong><span>${escHtml(text)}</span></div></div>`;
}

// ─────────────────────────────────────────────────────────────
// ARSHIYA — GPS, FORM HELPERS, DROP TAG
// ─────────────────────────────────────────────────────────────

async function onGPS() {
  const btn = $('btn-gps');
  const statusEl = $('gps-status');
  btn.disabled = true;
  statusEl.textContent = 'Getting a fix';

  const pos = await getPosition();
  if (pos) {
    $('f-location').value = formatCoords(pos);
    $('f-location').dataset.geo = JSON.stringify({ lat: pos.lat, lon: pos.lon });
    statusEl.textContent = `GPS ±${pos.accuracy} m`;
    updateTagPreview();
  } else {
    statusEl.textContent = 'No GPS fix, type it in';
    toast('No GPS fix. Type the location instead.', 'warning');
  }
  btn.disabled = false;
}

function updateTagPreview() {
  const val = (id) => $(id).value.trim();
  $('tag-title').textContent    = val('f-title') || 'Untitled report';
  $('tag-location').textContent = val('f-location') || 'No location';
  $('tag-category').textContent = val('f-category') || 'No category';
  const prio = $('tag-priority');
  prio.dataset.prio = val('f-priority');
  prio.textContent  = val('f-priority') || 'No priority';
}

function markTagSigned(incident) {
  $('report-tag').classList.add('drop-tag--signed');
  $('tag-kicker').textContent = `Signed report ${shortId(incident.incidentId)} · ${fmtTime(incident.createdAt)}`;
}

function resetReportForm() {
  $('report-form').reset();
  $('desc-count').textContent = '0';
  $('f-location').dataset.geo = '';
  $('gps-status').textContent = '';
  $('duplicate-warning').classList.add('hidden');
  $('report-qr-output').classList.add('hidden');
  $('report-form').classList.remove('hidden');
  $('report-tag').classList.remove('drop-tag--signed');
  $('tag-kicker').textContent = 'Draft, not signed yet';
  $('report-qr-canvas').innerHTML = `<span class="drop-tag__qr-empty">${icon('qr')}QR appears after signing</span>`;
  updateTagPreview();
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
      warn.innerHTML = notice('warning', 'alert', `Possible duplicate of ${shortId(dupes[0].id)}, ${Math.round(dupes[0].score * 100)}% match`, dupes[0].reasons.join(' · '));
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
    markTagSigned(incident);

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
    result.textContent = 'Not a valid DeadDrop QR code.';
    return;
  }

  const { type } = payload;

  if (type === 'deaddrop.identity') {
    await db.addToRoster({ fingerprint: payload.fingerprint, publicKey: payload.publicKey, addedAt: new Date().toISOString() });
    result.classList.add('alert', 'alert--success');
    result.textContent = `Identity added: ${payload.fingerprint}`;
    toast('Identity added to roster', 'success');

  } else if (type === 'deaddrop.incident') {
    const { incident, signature, signerKey } = payload;
    const valid = await verifyData(signerKey, { type, version: payload.version, incident, ts: payload.ts }, signature);
    if (!valid) {
      result.classList.add('alert', 'alert--error');
      result.textContent = 'Signature invalid — this report may have been tampered with.';
      toast('Invalid signature — report rejected', 'error');
      return;
    }
    const existing = await db.getIncidents();
    if (existing.find(e => e.incidentId === incident.incidentId)) {
      result.classList.add('alert', 'alert--warning');
      result.textContent = `Already have incident ${incident.incidentId}.`;
      return;
    }

    // Duplicate check on import
    const dupes = findDuplicates(incident, existing);
    await db.saveIncident(incident);
    await appendAudit(identity, 'INCIDENT_RECEIVED', { incidentId: incident.incidentId, from: incident.reporter });
    await renderDashboard();

    if (dupes.length > 0) {
      result.classList.add('alert', 'alert--warning');
      result.textContent = `Imported ${incident.incidentId} — possible duplicate: ${dupes[0].reasons.join(', ')}`;
      toast(`Imported — possible duplicate of ${dupes[0].id}`, 'warning');
    } else {
      result.classList.add('alert', 'alert--success');
      result.textContent = `Incident ${incident.incidentId} imported and signature verified.`;
      toast(`Incident ${incident.incidentId} imported`, 'success');
    }

  } else if (type === 'deaddrop.status') {
    const { incidentId, newStatus, reportHash, signature, signerKey } = payload;
    const valid = await verifyData(signerKey, { type, version: payload.version, incidentId, newStatus, reportHash, ts: payload.ts }, signature);
    if (!valid) {
      result.classList.add('alert', 'alert--error');
      result.textContent = 'Status update signature invalid.';
      toast('Status update rejected — invalid signature', 'error');
      return;
    }
    const inc = await db.getIncident(incidentId);
    if (!inc) {
      result.classList.add('alert', 'alert--error');
      result.textContent = `Incident ${incidentId} not found on this device.`;
      return;
    }
    if (!canTransition(inc.status, newStatus)) {
      result.classList.add('alert', 'alert--warning');
      result.textContent = `Rejected: cannot move from "${inc.status}" to "${newStatus}". Possible replay attack.`;
      toast('Status update rejected — out of order', 'warning');
      return;
    }
    inc.status = newStatus;
    inc.timeline = [...(inc.timeline || []), { status: newStatus, at: new Date().toISOString() }];
    await db.saveIncident(inc);
    await appendAudit(identity, 'STATUS_UPDATED', { incidentId, to: newStatus });
    await renderDashboard();
    result.classList.add('alert', 'alert--success');
    result.textContent = `${incidentId} updated to "${newStatus}".`;
    toast(`${incidentId} → ${newStatus}`, 'success');

  } else {
    result.classList.add('alert', 'alert--error');
    result.textContent = `Unknown message type: ${type}`;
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
  const div = document.createElement('article');
  div.className = 'drop-tag drop-tag--signed';
  div.style.marginTop = '16px';
  div.innerHTML = `
    <span class="drop-tag__hole" aria-hidden="true"></span>
    <span class="drop-tag__kicker">Signed status update</span>
    <h3 class="drop-tag__title">${escHtml(inc.status === 'In Progress' ? 'In progress' : inc.status)}</h3>
    <p class="drop-tag__loc">Scan on another device to move ${escHtml(shortId(inc.incidentId))} forward.</p>`;
  const canvas = document.createElement('div');
  canvas.className = 'drop-tag__qr';
  renderQR(canvas, JSON.stringify(signed));
  div.appendChild(canvas);
  div.insertAdjacentHTML('beforeend', `<div class="drop-tag__foot"><span>Signer</span><code>${escHtml(identity.fingerprint)}</code></div>`);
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
