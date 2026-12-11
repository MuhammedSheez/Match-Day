'use strict';

/* ==========================================================================
   Matchday — shared client core: state, helpers, UI primitives, components
   ========================================================================== */

const app = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const toastRoot = document.getElementById('toast-root');

const LS = {
  host: 'matchday.hostCode',
  team: 'matchday.teamCode',
  seasonHost: 'matchday.seasonHostCode'
};

const state = {
  hostCode: localStorage.getItem(LS.host) || '',
  teamCode: localStorage.getItem(LS.team) || '',
  seasonHostCode: localStorage.getItem(LS.seasonHost) || '',
  host: null,
  team: null,
  pub: null,
  pubCode: '',
  hostTab: 'overview',
  matchFilter: 'all',
  joinCode: '',
  modals: [],
  keepModal: false,
  publicSection: ''
};

const TOURNAMENT_STATUS_LABELS = {
  draft: 'Draft',
  registration: 'Registration open',
  group_stage: 'Group stage',
  knockout: 'Knockout',
  completed: 'Completed'
};

const MATCH_STATUS_LABELS = {
  scheduled: 'Scheduled',
  live: 'Live',
  finished: 'Full time',
  bye: 'Bye'
};

const TEAM_STATUS_LABELS = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Not accepted'
};

const STAGE_LABELS = {
  group: 'Group stage',
  r32: 'Round of 32',
  r16: 'Round of 16',
  qf: 'Quarter-final',
  sf: 'Semi-final',
  final: 'Final'
};

/* ==========================================================================
   Icons
   ========================================================================== */
const ICONS = {
  ball: '<circle cx="12" cy="12" r="9"/><path d="M12 7.2 16 10l-1.5 4.2h-5L8 10z"/><path d="M12 7.2V4.2M16 10l2.8-1M14.5 14.2l1.7 2.7M9.5 14.2 7.8 17M8 10 5.2 9"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  layout: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  bracket: '<path d="M3 5h5v5H3zM3 14h5v5H3zM13 9.5h5M18 9.5V7M18 9.5V12M13 14.5h5M18 14.5V17M18 14.5V12M8 7.5h5v9H8z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.09a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.09a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  external: '<path d="M15 3h6v6M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m11 12 9-9M17 3l4 4M15 5l3 3"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0z"/><circle cx="12" cy="10" r="2.8"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1a4 4 0 0 0 4 4M17 6h3v1a4 4 0 0 1-4 4"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-9 9 9 9 0 0 1-8.5-6M3 12a9 9 0 0 1 9-9 9 9 0 0 1 8.5 6"/><path d="M21 4v5h-5M3 20v-5h5"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20.1l1.2-1.2"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  play: '<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  spark: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  whistle: '<path d="M3 11h9l5-5 3 3-5 5v2a4 4 0 0 1-8 0v-2H3z"/><circle cx="20" cy="6" r="2"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.5 2.1L8 9.6a16 16 0 0 0 6 6l1.2-1.2a2 2 0 0 1 2.1-.5c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'
};

function icon(name, cls = '') {
  const path = ICONS[name] || ICONS.ball;
  return `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

/* ==========================================================================
   General helpers
   ========================================================================== */
function esc(value) {
  return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));
}

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function avatarHTML(name, extraClass = '') {
  return `<div class="avatar ${extraClass}" aria-hidden="true">${esc(initials(name))}</div>`;
}

function pluralize(count, singular, plural) {
  if (count === 1) return `${count} ${singular}`;
  if (plural) return `${count} ${plural}`;
  if (/[^aeiou]y$/i.test(singular)) return `${count} ${singular.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(singular)) return `${count} ${singular}es`;
  return `${count} ${singular}s`;
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function fmtDate(iso) {
  if (!iso) return 'Time TBC';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Time TBC';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

function fmtDateLong(iso) {
  if (!iso) return 'Time TBC';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Time TBC';
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function fmtTime(iso) {
  if (!iso) return 'TBC';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'TBC';
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function fmtDateTime(iso) {
  if (!iso) return 'Time TBC';
  return `${fmtDate(iso)} · ${fmtTime(iso)}`;
}

function dateKey(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function dateHeading(iso) {
  if (!iso) return 'Kickoff time to be confirmed';
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  if (dateKey(d.toISOString()) === dateKey(today.toISOString())) return 'Today';
  if (dateKey(d.toISOString()) === dateKey(tomorrow.toISOString())) return 'Tomorrow';
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

function localInputToISO(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function countdownText(iso) {
  if (!iso) return 'Time TBC';
  const diff = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(diff)) return 'Time TBC';
  if (diff <= 0) return 'Kicked off';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `in ${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `in ${hours}h ${minutes % 60}m`;
  const days = Math.floor(hours / 24);
  return `in ${days}d ${hours % 24}h`;
}

function stageText(match) {
  if (!match) return '';
  if (match.stage === 'group') return match.group ? `Group ${match.group}` : 'Group stage';
  return STAGE_LABELS[match.stage] || match.stageLabel || match.stage;
}

function formatLabel(format) {
  return format === 'knockout' ? 'Knockout only' : 'Groups + knockout';
}

function groupNameSpaced(name) {
  return name ? `Group ${name}` : 'Unassigned';
}

/* ==========================================================================
   API
   ========================================================================== */
async function api(path, options = {}) {
  const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
  if (options.host) headers['x-host-code'] = options.hostCode || state.hostCode;
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined
    });
  } catch {
    const err = new Error('Could not reach the server. Check your connection and try again.');
    err.status = 0;
    throw err;
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const err = new Error((data && data.error) || `Request failed (${response.status})`);
    err.status = response.status;
    throw err;
  }
  return data;
}

async function loadHost(options = {}) {
  if (!state.hostCode) return false;
  try {
    state.host = await api('/host/tournament', { host: true });
    return true;
  } catch (err) {
    state.host = null;
    if (err.status === 401 || err.status === 404) {
      state.hostCode = '';
      localStorage.removeItem(LS.host);
    }
    if (!options.silent) toast(err.message, 'error');
    return false;
  }
}

async function loadTeam(options = {}) {
  if (!state.teamCode) return false;
  try {
    state.team = await api(`/team/${encodeURIComponent(state.teamCode)}`);
    return true;
  } catch (err) {
    state.team = null;
    if (err.status === 404 || err.status === 401) {
      state.teamCode = '';
      localStorage.removeItem(LS.team);
    }
    if (!options.silent) toast(err.message, 'error');
    return false;
  }
}

/* ==========================================================================
   Toasts, modals, clipboard
   ========================================================================== */
function toast(message, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const iconName = type === 'error' ? 'alert' : type === 'success' ? 'check' : 'spark';
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `${icon(iconName, 't-icon')}<span>${esc(message)}</span>`;
  toastRoot.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
  toastRoot.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity .25s ease, transform .25s ease';
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    setTimeout(() => el.remove(), 260);
  }, 3800);
}

function modalFocusables() {
  const modal = topModalEl();
  if (!modal) return [];
  return Array.from(modal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
    .filter((el) => el.getClientRects().length > 0);
}

function hasModal() {
  return state.modals.length > 0;
}

function topModalEl() {
  const entry = state.modals[state.modals.length - 1];
  return entry ? entry.el.querySelector('.modal') : null;
}

function trapModalFocus(event) {
  const modal = topModalEl();
  if (!modal) return;
  const focusables = modalFocusables();
  if (!focusables.length) {
    event.preventDefault();
    modal.focus({ preventScroll: true });
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !modal.contains(active))) {
    event.preventDefault();
    last.focus({ preventScroll: true });
  } else if (!event.shiftKey && (active === last || !modal.contains(active))) {
    event.preventDefault();
    first.focus({ preventScroll: true });
  }
}

function openModal({ title, subtitle = '', body = '', footer = '', size = '', onClose = null }) {
  const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const layer = document.createElement('div');
  layer.className = 'modal-layer';
  layer.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}" tabindex="-1">
        <div class="modal-head">
          <div>
            <h2>${esc(title)}</h2>
            ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
          </div>
          <button type="button" class="modal-close" data-close-modal aria-label="Close">×</button>
        </div>
        <div class="modal-body">${body}</div>
        ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
      </div>
    </div>`;
  modalRoot.appendChild(layer);
  const entry = { el: layer, returnFocus, cancel: onClose };
  state.modals.push(entry);
  app.inert = true;
  document.body.style.overflow = 'hidden';
  const modal = layer.querySelector('.modal');
  const target = layer.querySelector('[autofocus]')
    || layer.querySelector('input:not([type="hidden"]), select, textarea')
    || layer.querySelector('.modal-close')
    || modal;
  if (target) target.focus({ preventScroll: true });
  return entry;
}

function closeModal() {
  const entry = state.modals.pop();
  if (!entry) return;
  entry.el.remove();
  if (!state.modals.length) {
    app.inert = false;
    document.body.style.overflow = '';
  }
  if (entry.returnFocus && entry.returnFocus.isConnected) {
    entry.returnFocus.focus({ preventScroll: true });
  } else if (state.modals.length) {
    const below = topModalEl();
    if (below && !below.contains(document.activeElement)) below.focus({ preventScroll: true });
  }
  if (typeof entry.cancel === 'function') entry.cancel();
}

function closeAllModals() {
  let restoreTo = null;
  while (state.modals.length) {
    const entry = state.modals.pop();
    entry.el.remove();
    if (entry.returnFocus && entry.returnFocus.isConnected) restoreTo = entry.returnFocus;
    if (typeof entry.cancel === 'function') entry.cancel();
  }
  app.inert = false;
  document.body.style.overflow = '';
  if (restoreTo) restoreTo.focus({ preventScroll: true });
}

function confirmDialog({ title, message, confirmLabel = 'Confirm', tone = 'primary' }) {
  return new Promise((resolve) => {
    let settled = false;
    const entry = openModal({
      title,
      body: `<p class="muted" style="line-height:1.65">${esc(message)}</p>`,
      size: 'narrow',
      footer: `<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
        <button type="button" class="btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}" id="confirm-yes">${esc(confirmLabel)}</button>`,
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      }
    });
    const yes = entry.el.querySelector('#confirm-yes');
    if (yes) {
      yes.addEventListener('click', () => {
        if (settled) return;
        settled = true;
        closeModal();
        resolve(true);
      });
    }
  });
}

async function copyText(text, message = 'Copied to clipboard') {
  const value = String(text || '');
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
    } else {
      const el = document.createElement('textarea');
      el.value = value;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      el.remove();
    }
    toast(message, 'success');
  } catch {
    toast('Could not copy automatically. Select the text and copy it manually.', 'error');
  }
}

/* ==========================================================================
   Shared visual components
   ========================================================================== */
function brandHTML(link = '#/') {
  return `<a class="brand" href="${link}" aria-label="Matchday home">
    <span class="brand-mark">${icon('ball')}</span>
    <span>Matchday</span>
  </a>`;
}

function navMenuHTML(items, label = 'Menu', className = '') {
  return `<details class="nav-more ${className}">
    <summary aria-label="Open navigation menu">${icon('list')}<span>${esc(label)}</span></summary>
    <div class="nav-more-panel">${items.join('')}</div>
  </details>`;
}

function creditHTML(context = '') {
  return `<div class="footer-credit">
    <div class="footer-brand">
      ${brandHTML()}
      <span>${esc(context || 'Tournament HQ for people who actually run the games.')}</span>
    </div>
    <div class="footer-author">
      <span>Designed and developed by <strong>Muhammed Sheez</strong></span>
      <a class="credit-link" href="https://www.instagram.com/matchday_game/" target="_blank" rel="noopener noreferrer">Official Instagram @matchday_game</a>
      <a class="credit-link" href="https://www.instagram.com/mohd_sheezz/" target="_blank" rel="noopener noreferrer">Instagram @mohd_sheezz</a>
    </div>
    <div class="footer-legal">© 2026 Muhammed Sheez. All rights reserved.</div>
  </div>`;
}

function footerHTML(context = '') {
  return `<footer class="site-footer">
    <div class="shell footer-inner">${creditHTML(context)}</div>
  </footer>`;
}

function authCreditHTML() {
  return `<div class="auth-credit">
    Designed and developed by <strong>Muhammed Sheez</strong><br>
    <a href="https://www.instagram.com/matchday_game/" target="_blank" rel="noopener noreferrer">Matchday on Instagram @matchday_game</a><br>
    <a href="https://www.instagram.com/mohd_sheezz/" target="_blank" rel="noopener noreferrer">Instagram @mohd_sheezz</a> · © 2026 Muhammed Sheez. All rights reserved.
  </div>`;
}

function statusBadge(status) {
  const label = TOURNAMENT_STATUS_LABELS[status] || MATCH_STATUS_LABELS[status] || TEAM_STATUS_LABELS[status] || status;
  return `<span class="badge ${esc(status)}"><span class="dot"></span>${esc(label)}</span>`;
}

function emptyState({ iconName = 'ball', title, message, action = '' }) {
  return `<div class="empty-state">
    <div class="empty-icon">${icon(iconName)}</div>
    <h3>${esc(title)}</h3>
    <p>${esc(message)}</p>
    ${action}
  </div>`;
}

function scoreText(match) {
  if (match.scoreA === null || match.scoreA === undefined || match.scoreB === null || match.scoreB === undefined) return null;
  return `${match.scoreA} - ${match.scoreB}`;
}

function winnerClass(match, team) {
  if (!team || !match.winnerId) return '';
  return match.winnerId === team.id ? 'winner' : '';
}

function matchCardHTML(match, options = {}) {
  const host = Boolean(options.host);
  const teamA = match.teamA;
  const teamB = match.teamB;
  const score = scoreText(match);
  const isLive = match.status === 'live';
  const showScore = score && (match.status === 'live' || match.status === 'finished');
  const pens = match.penaltyA !== null && match.penaltyA !== undefined && match.penaltyB !== null && match.penaltyB !== undefined
    ? `${match.penaltyA}-${match.penaltyB} pens`
    : '';
  const metaBits = [];
  if (match.kickoff) metaBits.push(`${icon('clock')}<span>${esc(fmtDateTime(match.kickoff))}</span>`);
  metaBits.push(`${icon('pin')}<span>${esc(match.venue ? match.venue.name : 'Venue TBC')}</span>`);

  const actionButton = host
    ? `<button type="button" class="btn btn-ghost btn-sm" data-action="edit-match" data-id="${match.id}">${match.status === 'finished' ? 'Edit result' : 'Manage'}</button>`
    : '';

  return `<article class="match-card ${isLive ? 'live' : ''}">
    <div class="match-top">
      <span class="badge group">${esc(stageText(match))}</span>
      ${match.round && match.stage === 'group' ? `<span>Round ${match.round}</span>` : ''}
      <span class="sep">·</span>
      ${statusBadge(match.status)}
      ${match.notes ? `<span class="sep">·</span><span title="${esc(match.notes)}">${esc(match.notes.length > 44 ? match.notes.slice(0, 44) + '…' : match.notes)}</span>` : ''}
    </div>
    <div class="match-body">
      <div class="match-team ${teamA ? winnerClass(match, teamA) : 'tbd'}">
        ${teamA ? avatarHTML(teamA.name, 'sm dark') : ''}
        <span class="name">${teamA ? esc(teamA.name) : 'To be decided'}</span>
      </div>
      <div class="score-box ${isLive ? 'live' : ''}">
        ${showScore ? esc(score) : '<span class="muted-2">vs</span>'}
        ${pens ? `<span class="pens">${esc(pens)}</span>` : ''}
      </div>
      <div class="match-team right ${teamB ? winnerClass(match, teamB) : 'tbd'}">
        <span class="name">${teamB ? esc(teamB.name) : 'To be decided'}</span>
        ${teamB ? avatarHTML(teamB.name, 'sm dark') : ''}
      </div>
    </div>
    <div class="match-bottom">
      <div class="match-meta-list">${metaBits.map((bit) => `<span>${bit}</span>`).join('')}</div>
      <div class="match-actions">${actionButton}</div>
    </div>
  </article>`;
}

function standingsTable(group, options = {}) {
  const qualifyCount = Number(options.qualifyCount) || 0;
  const meId = options.meId || null;
  if (!group.standings.length) {
    return `<div class="empty-state" style="border:0;padding:24px 16px">
      <p class="small muted">No teams in this group yet.</p>
    </div>`;
  }
  const rows = group.standings.map((row, index) => {
    const qualifying = qualifyCount && index < qualifyCount;
    const isMe = meId && row.teamId === meId;
    const diffClass = row.goalDiff > 0 ? 'positive' : row.goalDiff < 0 ? 'negative' : '';
    return `<tr class="${qualifying ? 'qualify' : ''} ${isMe ? 'is-me' : ''}">
      <td class="pos">${index + 1}</td>
      <td class="team-cell">${esc(row.name)}</td>
      <td class="num">${row.played}</td>
      <td class="num">${row.won}</td>
      <td class="num">${row.drawn}</td>
      <td class="num">${row.lost}</td>
      <td class="num">${row.goalsFor}</td>
      <td class="num">${row.goalsAgainst}</td>
      <td class="num diff ${diffClass}">${row.goalDiff > 0 ? '+' : ''}${row.goalDiff}</td>
      <td class="pts">${row.points}</td>
    </tr>`;
  }).join('');
  return `<div class="table-wrap"><table>
    <thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Pts</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>
  ${qualifyCount ? `<div class="standings-legend"><span class="swatch"></span>Top ${qualifyCount} ${qualifyCount === 1 ? 'qualifies' : 'qualify'} for the knockout</div>` : ''}`;
}

function bracketCardHTML(match, options = {}) {
  const clickable = Boolean(options.clickable);
  const teamA = match.teamA;
  const teamB = match.teamB;
  const scoreA = match.scoreA !== null && match.scoreA !== undefined ? match.scoreA : '';
  const scoreB = match.scoreB !== null && match.scoreB !== undefined ? match.scoreB : '';
  const hasScore = scoreA !== '' && scoreB !== '';
  const pens = match.penaltyA !== null && match.penaltyA !== undefined && match.penaltyB !== null && match.penaltyB !== undefined
    ? ` (${match.penaltyA}-${match.penaltyB})`
    : '';
  const row = (team, score) => {
    const winner = team && match.winnerId === team.id;
    return `<div class="bracket-row ${winner ? 'winner' : ''}">
      <span class="bname">${team ? esc(team.name) : '<span class="muted-2">To be decided</span>'}</span>
      <span class="bscore ${pens ? 'pens' : ''}">${hasScore ? esc(score === '' ? '-' : score) : ''}</span>
    </div>`;
  };
  return `<div class="bracket-match ${match.stage === 'final' ? 'final' : ''}" ${clickable ? `data-action="edit-match" data-id="${match.id}" role="button" tabindex="0"` : ''}>
    ${row(teamA, scoreA)}
    ${row(teamB, scoreB)}
    <div class="bracket-match-meta">
      <span>${match.kickoff ? esc(fmtDate(match.kickoff)) + ' · ' + esc(fmtTime(match.kickoff)) : 'Time TBC'}</span>
      <span>${esc(match.venue ? match.venue.name : '')}</span>
    </div>
    ${pens ? `<div class="bracket-match-meta"><span>Penalties ${esc(pens.trim())}</span><span>${esc(match.status === 'finished' ? 'FT' : match.status)}</span></div>` : ''}
  </div>`;
}

function bracketHTML(bracket, options = {}) {
  if (!bracket) return '';
  return `<div class="bracket-scroll"><div class="bracket">
    ${bracket.rounds.map((round) => `<div class="bracket-round">
      <div class="bracket-round-title"><span>${esc(round.label)}</span><span>${round.matches.length}</span></div>
      <div class="bracket-round-matches">
        ${round.matches.map((match) => bracketCardHTML(match, options)).join('')}
      </div>
    </div>`).join('')}
  </div></div>`;
}

function championBannerHTML(bracket, teams) {
  if (!bracket || !bracket.champion) return '';
  const team = teams.find((entry) => entry.id === bracket.champion);
  if (!team) return '';
  return `<div class="champion-banner">
    <div class="trophy">${icon('trophy')}</div>
    <div>
      <span class="kicker">Champions</span>
      <h3>${esc(team.name)}</h3>
      <p>Winners of the knockout bracket.</p>
    </div>
  </div>`;
}

function squadRowHTML(player = {}) {
  return `<div class="squad-edit-row" data-squad-row>
    <input name="number" type="number" min="0" max="99" placeholder="#" value="${player.number === null || player.number === undefined ? '' : esc(player.number)}" aria-label="Shirt number">
    <input name="playerName" placeholder="Player name" value="${esc(player.name || '')}" aria-label="Player name">
    <input name="position" placeholder="Position" value="${esc(player.position || '')}" aria-label="Position">
    <button type="button" class="remove-row" data-action="remove-player-row" aria-label="Remove player">×</button>
  </div>`;
}

function squadEditorHTML(players = []) {
  const rows = players.length ? players.map(squadRowHTML).join('') : [squadRowHTML()].join('');
  return `<div class="squad-editor" data-squad-editor>${rows}</div>
    <button type="button" class="btn btn-ghost btn-sm" data-action="add-player-row" style="margin-top:9px">${icon('plus')} Add player</button>`;
}

function readSquad(scope) {
  return Array.from(scope.querySelectorAll('[data-squad-row]')).map((row) => {
    const inputs = row.querySelectorAll('input');
    return {
      name: inputs[1] ? inputs[1].value.trim() : '',
      number: inputs[0] ? inputs[0].value.trim() : '',
      position: inputs[2] ? inputs[2].value.trim() : ''
    };
  }).filter((player) => player.name);
}

function parseSquadText(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      let parts = line.split('|').map((part) => part.trim());
      if (parts.length === 1) parts = line.split(',').map((part) => part.trim());
      if (parts.length === 1) parts = line.split('\t').map((part) => part.trim());
      return { name: parts[0] || '', number: parts[1] || '', position: parts[2] || '' };
    })
    .filter((player) => player.name);
}

function groupOptionsHTML(groups, selected = '') {
  const names = (groups || []).map((group) => group.name);
  return `<option value="">Unassigned</option>` + names.map((name) =>
    `<option value="${esc(name)}" ${selected === name ? 'selected' : ''}>Group ${esc(name)}</option>`
  ).join('');
}

function downloadICS(match, tournamentName) {
  if (!match || !match.kickoff) {
    toast('This match does not have a kickoff time yet.', 'error');
    return;
  }
  const start = new Date(match.kickoff);
  const end = new Date(start.getTime() + 100 * 60000);
  const stamp = (date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const clean = (value) => String(value || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const home = match.teamA ? match.teamA.name : 'TBD';
  const away = match.teamB ? match.teamB.name : 'TBD';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Matchday//Tournament//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${match.id}@matchday`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${clean(`${home} vs ${away} — ${tournamentName}`)}`,
    `LOCATION:${clean(match.venue ? `${match.venue.name}${match.venue.address ? ', ' + match.venue.address : ''}` : '')}`,
    `DESCRIPTION:${clean(`${stageText(match)} · ${home} vs ${away}`)}`,
    'END:VEVENT',
    'END:VCALENDAR'
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${home}-vs-${away}`.replace(/[^A-Za-z0-9-]+/g, '-').toLowerCase() + '.ics';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}

function bootScreen(message, compact = false) {
  if (compact) {
    return `<div class="boot-inline" role="status" aria-live="polite">
      <span class="loader-mini" aria-hidden="true"><span></span></span>
      <span>${esc(message)}</span>
    </div>`;
  }
  return `<div class="boot" role="status" aria-live="polite">
    <div class="loader-scene" aria-hidden="true">
      <span class="loader-aura"></span>
      <span class="loader-orbit loader-orbit-a"></span>
      <span class="loader-orbit loader-orbit-b"></span>
      <span class="loader-shadow"></span>
      <span class="loader-ball"><span class="loader-ball-mark">M</span></span>
    </div>
    <div class="boot-copy">
      <span class="boot-kicker">MATCHDAY / TOURNAMENT HQ</span>
      <p>${esc(message)}</p>
      <span class="loader-progress" aria-hidden="true"><i></i></span>
    </div>
  </div>`;
}

function errorScreen(title, message) {
  return `<div class="auth-wrap"><div class="auth-card center">
    <div class="boot-mark" style="margin:0 auto 18px">M</div>
    <h1>${esc(title)}</h1>
    <p>${esc(message)}</p>
    <a class="btn btn-primary" href="#/">Back to Matchday</a>
    ${authCreditHTML()}
  </div></div>`;
}
