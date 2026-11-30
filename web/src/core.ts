// Core utilities: session, API client (chaos headers, 429 retry), hashed classes, random ids, UI helpers.
import { CSS } from './styles';
import { t } from './i18n';

// ---------- settings ----------
export type AnimSpeed = 'normal' | 'slow' | 'off';
export interface Chaos { on: boolean; latency: boolean; err: number; rl: number; randomIds: boolean; anim: AnimSpeed; banner: boolean; campaign: boolean; }
const qs = new URLSearchParams(location.search);
export const chaos: Chaos = Object.assign({ on: false, latency: true, err: 15, rl: 10, randomIds: true, anim: 'normal', banner: false, campaign: false }, JSON.parse(localStorage.getItem('parimipractice.chaos') || '{}'));
if (qs.get('chaos')) chaos.on = qs.get('chaos') === 'on';
if (qs.get('latency')) chaos.latency = qs.get('latency') !== 'off';
if (qs.get('ids')) chaos.randomIds = qs.get('ids') !== 'stable';
// Opt-in UI hazards (all OFF by default): ?anim=slow|off|normal, ?banner=on|off, ?campaign=on|off
{ const a = qs.get('anim'); if (a === 'slow' || a === 'off' || a === 'normal') chaos.anim = a; }
if (qs.get('banner')) chaos.banner = qs.get('banner') === 'on';
if (qs.get('campaign')) chaos.campaign = qs.get('campaign') === 'on';
if (!['normal', 'slow', 'off'].includes(chaos.anim)) chaos.anim = 'normal';
export const saveChaos = () => localStorage.setItem('parimipractice.chaos', JSON.stringify(chaos));

// ---------- hashed classes + random ids ----------
const salt = Math.random().toString(36).slice(2, 7);
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
const clsMap = new Map<string, string>();
function mapCls(n: string) { if (!chaos.randomIds) return 'x-' + n; let v = clsMap.get(n); if (!v) { v = 'c' + hash(n + salt).slice(0, 6); clsMap.set(n, v); } return v; }
/** cx('btn primary') → hashed class names for this page load. */
export const cx = (names: string) => names.split(/\s+/).filter(Boolean).map(mapCls).join(' ');
/** rid('email') → an id that changes every render/load (like auto-generated ids in component libraries). */
export const rid = (p: string) => (chaos.randomIds ? `${p}-${Math.random().toString(36).slice(2, 7)}` : p);
export function R<K extends string>(...keys: K[]): Record<K, string> { const o = {} as Record<K, string>; keys.forEach((k) => (o[k] = rid(k))); return o; }
let styleEl: HTMLStyleElement | null = null;
/** Animation speed multiplier from the Chaos panel ("Animation speed": Normal 1x, Slow 3x, Off 0) and prefers-reduced-motion (0). */
export const reducedMotion = () => !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const motionFactor = () => (chaos.anim === 'off' || reducedMotion() ? 0 : chaos.anim === 'slow' ? 3 : 1);
/** A JS-timed animation length (ms) scaled like the CSS ones. */
export const motionMs = (base: number) => Math.round(base * motionFactor());
const scaleDur = (css: string, k: number) => k === 1 ? css : css.replace(/((?:animation|transition)(?:-duration|-delay)?:)([^;}]*)/g, (_, p: string, v: string) => p + v.replace(/(\d*\.?\d+)(ms|s)\b/g, (_m: string, n: string, u: string) => String(+(parseFloat(n) * k).toFixed(3)) + u));
export function installStyles() {
  if (!styleEl) { styleEl = document.createElement('style'); document.head.appendChild(styleEl); }
  const css = CSS.replace(/\.x-([a-zA-Z0-9_-]+)/g, (_, n) => '.' + mapCls(n)).replace(/@keyframes x-/g, '@keyframes ' + mapCls('kf') + '-').replace(/animation:x-/g, 'animation:' + mapCls('kf') + '-');
  const off = `*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important}.${mapCls('spinner')}{animation-duration:.8s!important}`;
  styleEl.textContent = (chaos.anim === 'slow' ? scaleDur(css, 3) : css) + (chaos.anim === 'off' ? off : '') + `@media (prefers-reduced-motion: reduce){${off}}`;
  document.documentElement.dataset.anim = chaos.anim;
}

// ---------- DOM helpers ----------
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const money = (cents: number) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const dateLoc = () => { const l = document.documentElement.lang; return l === 'es' ? 'es-US' : l === 'ar' ? 'ar' : 'en-US'; }; // Section 9: ar formats dates in Arabic
export const fmtDate = (iso: string) => new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString(dateLoc(), { month: 'short', day: 'numeric', year: 'numeric' });
export const fmtDateTime = (local: string) => new Date(local).toLocaleString(dateLoc(), { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const fmtTime = (local: string) => new Date(local).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const ageOf = (dob: string) => Math.floor((Date.now() - Date.parse(dob)) / 31557600000);
export const initials = (n: string) => n.replace(/^Dr\.\s*/, '').split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();

// ---------- session ----------
export interface User { id: string; name: string; email: string; role: 'patient' | 'doctor' | 'nurse' | 'frontdesk' | 'admin' | 'auditor'; patientId?: string; providerId?: string; clinicId?: string; }
// Section 7: where the session lives. Default 'local' (localStorage, unchanged). Opt-in with ?session=cookie (HttpOnly cookie set by
// the server, nothing auth-related in localStorage) or ?session=indexeddb (token + user in IndexedDB "parimipractice" → store "session").
// The mode itself is remembered in localStorage["parimipractice.sessionMode"]; ?session=local switches back.
export type SessionMode = 'local' | 'cookie' | 'indexeddb';
{ const q = (new URLSearchParams(location.search).get('session') || '').toLowerCase(); if (q === 'local' || q === 'cookie' || q === 'indexeddb') localStorage.setItem('parimipractice.sessionMode', q); }
export const sessionMode = (): SessionMode => (localStorage.getItem('parimipractice.sessionMode') as SessionMode) || 'local';
const mem: { token: string | null; user: User | null } = { token: null, user: null };
const idb = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> => new Promise((res) => {
  try {
    const o = indexedDB.open('parimipractice', 1); o.onupgradeneeded = () => o.result.createObjectStore('session');
    o.onerror = () => res(undefined);
    o.onsuccess = () => { const tx = o.result.transaction('session', mode); const r = fn(tx.objectStore('session')); tx.oncomplete = () => { o.result.close(); res(r ? (r as IDBRequest<T>).result : undefined); }; tx.onerror = () => res(undefined); };
  } catch { res(undefined); }
});
/** Loads an IndexedDB session into memory before the first render (no-op in the other modes). */
export async function sessionReady() {
  if (sessionMode() !== 'indexeddb') return;
  const v = await idb<any>('readonly', (s) => s.get('auth')); mem.token = v?.token ?? null; mem.user = v?.user ?? null;
}
export const session = {
  get token(): string | null { const m = sessionMode(); return m === 'local' ? localStorage.getItem('parimipractice.token') : m === 'indexeddb' ? mem.token : null; },
  get user(): User | null {
    const m = sessionMode(); if (m === 'indexeddb') return mem.user;
    try { return JSON.parse(localStorage.getItem('parimipractice.user') || 'null'); } catch { return null; }
  },
  set(token: string, user: User) {
    const m = sessionMode();
    if (m === 'indexeddb') { mem.token = token; mem.user = user; idb('readwrite', (s) => { s.put({ token, user, savedAt: new Date().toISOString() }, 'auth'); }); return; }
    if (m === 'cookie') { localStorage.setItem('parimipractice.user', JSON.stringify(user)); return; } // profile only; the token rides the HttpOnly cookie
    localStorage.setItem('parimipractice.token', token); localStorage.setItem('parimipractice.user', JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem('parimipractice.token'); localStorage.removeItem('parimipractice.user');
    if (sessionMode() === 'indexeddb') { mem.token = null; mem.user = null; idb('readwrite', (s) => { s.delete('auth'); }); }
    if (sessionMode() === 'cookie') fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
  },
};
/** Section 7: in cookie mode an expired/missing cookie shows a re-login prompt instead of a silent redirect. */
let reloginOpen = false;
export function reloginPrompt() {
  if (reloginOpen) return; reloginOpen = true;
  const el = document.createElement('div'); el.className = cx('modal'); el.dataset.relogin = '';
  el.innerHTML = `<div class="${cx('modalpanel')}" role="alertdialog" aria-modal="true" aria-labelledby="pp-relogin-h" aria-describedby="pp-relogin-p" style="width:420px"><div class="${cx('stack')}"><h2 id="pp-relogin-h">Session expired</h2><p id="pp-relogin-p">Your session has expired. Sign in again to continue.</p><div class="${cx('row')}"><button class="${cx('btn primary')}" data-go>Sign in again</button></div></div></div>`;
  document.body.appendChild(el); const b = el.querySelector<HTMLButtonElement>('[data-go]')!; b.focus();
  b.onclick = () => { reloginOpen = false; el.remove(); sessionStorage.setItem('parimipractice.after', location.hash); session.clear(); location.hash = '#/login'; };
}

// Section 10: opt-in intermittent app bugs for flaky-test triage. ?bug=stale-read (saved), ?bug=off clears.
{ const b = new URLSearchParams(location.search).get('bug'); if (b === 'off') localStorage.removeItem('parimipractice.bug'); else if (b) localStorage.setItem('parimipractice.bug', b); }
export const bugFlag = () => localStorage.getItem('parimipractice.bug') || '';

// ---------- API ----------
export class ApiError extends Error { constructor(public status: number, public code: string, message: string, public data: any = {}) { super(message); } }
let rateBar: HTMLElement | null = null;
function showRate(sec: number) { if (!rateBar) { rateBar = document.createElement('div'); rateBar.className = cx('ratebar'); rateBar.setAttribute('role', 'status'); document.body.appendChild(rateBar); } rateBar.textContent = `Rate limited (429). Retrying in ${sec}s…`; }
function hideRate() { rateBar?.remove(); rateBar = null; }
export async function api<T = any>(method: string, path: string, body?: unknown, opts: { retry429?: boolean; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json', 'x-parimipractice-chaos': chaos.on ? 'on' : 'off', 'x-parimipractice-latency': chaos.latency ? 'on' : 'off', 'x-parimipractice-error-rate': String(chaos.err), 'x-parimipractice-429-rate': String(chaos.rl) };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (session.token) headers.authorization = 'Bearer ' + session.token;
  if (bugFlag()) headers['x-parimipractice-bug'] = bugFlag(); // Section 10 opt-in intermittent app bugs
  if (sessionMode() === 'cookie' && path === '/auth/verify') { headers['x-parimipractice-session'] = 'cookie'; const ttl = new URLSearchParams(location.search).get('sessionTtl'); if (ttl) headers['x-parimipractice-session-ttl'] = ttl; }
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try { res = await fetch('/api' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: opts.signal }); }
    catch (e: any) { if (e?.name === 'AbortError') throw e; throw new ApiError(0, 'network', 'Network error. Check your connection and try again.'); }
    const data = await res.json().catch(() => ({}));
    if (res.status === 429 && opts.retry429 !== false && attempt < 3) {
      const wait = parseInt(res.headers.get('retry-after') || '2', 10);
      for (let s = wait; s > 0; s--) { showRate(s); await sleep(1000); }
      hideRate(); continue;
    }
    hideRate();
    if (res.status === 401 && sessionMode() === 'cookie' && session.user && !path.startsWith('/auth/')) reloginPrompt();
    else if (res.status === 401 && (data.error === 'token_expired' || data.error === 'invalid_token')) { session.clear(); location.hash = '#/login'; }
    if (!res.ok) throw new ApiError(res.status, data.error || 'error', data.message || `Request failed (${res.status})`, data);
    return data as T;
  }
}

// ---------- feedback ----------
let toastBox: HTMLElement | null = null;
export function toast(msg: string, kind: 'ok' | 'err' = 'ok', ms = 3500) {
  if (!toastBox || !document.body.contains(toastBox)) { toastBox = document.createElement('div'); toastBox.className = cx('toasts'); toastBox.setAttribute('aria-live', 'polite'); document.body.appendChild(toastBox); }
  const el = document.createElement('div'); el.className = cx(kind === 'err' ? 'toast t-err' : 'toast'); el.setAttribute('role', kind === 'err' ? 'alert' : 'status'); el.textContent = msg;
  toastBox.appendChild(el);
  // Exit: the toast stops being a status (role + aria removed) and fades out with the chosen animation speed, then detaches.
  setTimeout(() => { el.removeAttribute('role'); el.setAttribute('aria-hidden', 'true'); el.classList.add(...cx('t-out').split(' ')); setTimeout(() => el.remove(), motionMs(250)); }, ms);
}
export const skel = (h = 18, w = '100%') => `<div class="${cx('skel')}" style="height:${h}px;width:${w}" aria-hidden="true"></div>`;
export const skelRows = (n: number, h = 44) => `<div class="${cx('stack')}" aria-busy="true" aria-label="${t('common.loading')}">${Array.from({ length: n }, () => skel(h)).join('')}</div>`;
export function errorBox(e: any, retry?: () => void) {
  const id = rid('retry');
  const html = `<div class="${cx('alert')}" role="alert"><div><b>${esc(e?.status ? `Error ${e.status}` : 'Error')}</b> — ${esc(e?.message || e)}${e?.data?.traceId ? ` <span class="${cx('muted small')}">trace ${esc(e.data.traceId)}</span>` : ''}</div>${retry ? `<button class="${cx('btn sm')}" id="${id}">${t('common.retry')}</button>` : ''}</div>`;
  return { html, bind: () => retry && $(id)?.addEventListener('click', retry) };
}
/** Load data into a container with skeleton → content | error card with Retry. */
export async function load<T>(el: HTMLElement, fetcher: () => Promise<T>, render: (d: T) => void, skeleton = skelRows(4)) {
  el.innerHTML = skeleton;
  try { const d = await fetcher(); if (el.isConnected) render(d); }
  catch (e: any) { if (!el.isConnected) return; const b = errorBox(e, () => load(el, fetcher, render, skeleton)); el.innerHTML = b.html; b.bind(); }
}
export function badge(text: string) {
  const m: Record<string, string> = { booked: 'blue', 'checked-in': 'amber', 'in-room': 'teal', done: 'green', cancelled: 'red', 'no-show': 'red', Due: 'amber', Paid: 'green', Active: 'green', Sent: 'blue', Ordered: 'blue', 'Refill requested': 'blue', 'Renewal requested': 'amber', Completed: '', High: 'red', Moderate: 'amber', Low: 'green', H: 'red', L: 'amber' };
  return `<span class="${cx('badge ' + (m[text] ? 'b-' + m[text] : ''))}">${esc(text)}</span>`;
}

// ---------- CSV download ----------
export function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]); const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => q(r[c])).join(','))].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ---------- overlay helpers ----------
/** Closing animation: the real dialog is removed at once (so tests never see two dialogs); an empty, inert,
 * aria-hidden copy of its frame slides/fades out at the chosen animation speed. */
export function exitGhost(kind: 'drawer' | 'modal') {
  const ms = motionMs(200); if (!ms) return;
  const g = document.createElement('div'); g.className = cx(kind + ' ghost'); g.setAttribute('aria-hidden', 'true'); (g as any).inert = true;
  g.innerHTML = `<div class="${cx(kind + 'panel')}"></div>`; document.body.appendChild(g); setTimeout(() => g.remove(), ms);
}
export function overlay(kind: 'drawer' | 'modal', title: string, inner: string, labelId = rid('dlg')) {
  const wrap = document.createElement('div'); wrap.className = cx(kind);
  wrap.innerHTML = `<div class="${cx(kind + 'panel')}" role="dialog" aria-modal="true" aria-labelledby="${labelId}"><div class="${cx('row spread')}"><h2 id="${labelId}">${esc(title)}</h2><button class="${cx('btn ghost sm')}" aria-label="${t('common.close')}">✕</button></div>${inner}</div>`;
  document.body.appendChild(wrap);
  const close = () => { if (!wrap.isConnected) return; wrap.remove(); document.removeEventListener('keydown', onKey); exitGhost(kind); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  (wrap.querySelector('button[aria-label]') as HTMLElement).addEventListener('click', close);
  return { el: wrap, close };
}

// ---------- custom date picker (not a native input) ----------
export function datePicker(host: HTMLElement, opts: { value?: string; disablePast?: boolean; disableWeekends?: boolean; onChange: (iso: string) => void }) {
  let view = new Date(opts.value ? opts.value + 'T12:00:00' : Date.now()); view.setDate(1); let value = opts.value || '';
  const todayIso = new Date().toISOString().slice(0, 10);
  const render = () => {
    const y = view.getFullYear(), m = view.getMonth(); const first = new Date(y, m, 1).getDay(); const days = new Date(y, m + 1, 0).getDate();
    const label = view.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); const ids = R('prev', 'next');
    let cells = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => `<span>${d}</span>`).join('') + '<i></i>'.repeat(first);
    for (let d = 1; d <= days; d++) {
      const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`; const dow = new Date(y, m, d).getDay();
      const dis = (opts.disablePast && iso < todayIso) || (opts.disableWeekends && (dow === 0 || dow === 6));
      cells += `<button type="button" data-iso="${iso}" aria-label="${new Date(y, m, d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}" aria-selected="${iso === value}" ${dis ? 'disabled' : ''}>${d}</button>`;
    }
    host.innerHTML = `<div class="${cx('cal')}" role="group" aria-label="Choose a date"><div class="${cx('row spread')}" style="margin-bottom:8px"><button type="button" class="${cx('btn sm ghost')}" id="${ids.prev}" aria-label="Previous month">‹</button><b aria-live="polite">${label}</b><button type="button" class="${cx('btn sm ghost')}" id="${ids.next}" aria-label="Next month">›</button></div><div class="${cx('calgrid')}" role="grid">${cells.replace(/<i><\/i>/g, '<span></span>')}</div></div>`;
    $(ids.prev).onclick = () => { view.setMonth(view.getMonth() - 1); render(); };
    $(ids.next).onclick = () => { view.setMonth(view.getMonth() + 1); render(); };
    host.querySelectorAll<HTMLButtonElement>('button[data-iso]').forEach((b) => (b.onclick = () => { value = b.dataset.iso!; render(); opts.onChange(value); }));
  };
  render();
}

// ---------- canvas line/area chart (no DOM nodes for the data: a real testing pain) ----------
export function lineChart(canvas: HTMLCanvasElement, series: { label: string; color: string; values: number[] }[], labels: string[], opts: { band?: [number, number]; unit?: string; bars?: boolean } = {}) {
  const dpr = window.devicePixelRatio || 1; const w = canvas.clientWidth || 600, h = canvas.clientHeight || 280;
  canvas.width = w * dpr; canvas.height = h * dpr; const g = canvas.getContext('2d')!; g.scale(dpr, dpr);
  const pad = { l: 48, r: 16, t: 16, b: 34 }; const all = series.flatMap((s) => s.values).concat(opts.band ?? []);
  let min = Math.min(...all), max = Math.max(...all); const span = max - min || 1; min -= span * 0.12; max += span * 0.12; if (opts.bars) min = 0;
  const X = (i: number) => pad.l + (labels.length === 1 ? 0 : (i * (w - pad.l - pad.r)) / (labels.length - 1)); const Y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (h - pad.t - pad.b);
  const draw = (hover = -1) => {
    g.clearRect(0, 0, w, h); g.font = '11px system-ui, sans-serif'; g.fillStyle = '#6b7d90'; g.strokeStyle = '#e6ecf2'; g.lineWidth = 1;
    for (let k = 0; k <= 4; k++) { const v = min + ((max - min) * k) / 4; const y = Y(v); g.beginPath(); g.moveTo(pad.l, y); g.lineTo(w - pad.r, y); g.stroke(); g.fillText(v >= 1000 ? (v / 1000).toFixed(1) + 'k' : v.toFixed(v < 10 ? 1 : 0), 6, y + 4); }
    if (opts.band) { g.fillStyle = 'rgba(21,128,61,.08)'; g.fillRect(pad.l, Y(opts.band[1]), w - pad.l - pad.r, Y(opts.band[0]) - Y(opts.band[1])); }
    const step = Math.ceil(labels.length / 8); g.fillStyle = '#6b7d90'; labels.forEach((l, i) => { if (i % step === 0 || i === labels.length - 1) g.fillText(l, X(i) - 16, h - 12); });
    series.forEach((s, si) => {
      if (opts.bars) { const bw = Math.max(4, (w - pad.l - pad.r) / labels.length / (series.length + 0.6)); g.fillStyle = s.color; s.values.forEach((v, i) => g.fillRect(X(i) - (bw * series.length) / 2 + si * bw, Y(v), bw - 1, Y(min) - Y(v))); return; }
      g.strokeStyle = s.color; g.lineWidth = 2.5; g.beginPath(); s.values.forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)))); g.stroke();
      g.fillStyle = s.color; s.values.forEach((v, i) => { g.beginPath(); g.arc(X(i), Y(v), i === hover ? 5 : 3, 0, 7); g.fill(); });
    });
    if (hover >= 0) {
      const tip = [labels[hover], ...series.map((s) => `${s.label}: ${s.values[hover].toLocaleString()}${opts.unit ? ' ' + opts.unit : ''}`)];
      const tw = Math.max(...tip.map((x) => g.measureText(x).width)) + 16; let tx = X(hover) + 10; if (tx + tw > w) tx = X(hover) - tw - 10;
      g.fillStyle = 'rgba(11,31,51,.92)'; g.fillRect(tx, pad.t, tw, tip.length * 16 + 10); g.fillStyle = '#fff'; tip.forEach((x, i) => g.fillText(x, tx + 8, pad.t + 18 + i * 16));
    }
  };
  draw();
  // DOM mirror of the canvas tooltip (role=tooltip) + a readable data layer, so tests can assert hover values.
  let tipEl = canvas.parentElement?.querySelector(':scope > [data-chart-tooltip]') as HTMLElement | null;
  if (!tipEl && canvas.parentElement) { tipEl = document.createElement('div'); tipEl.dataset.chartTooltip = ''; tipEl.setAttribute('role', 'tooltip'); tipEl.className = cx('charttip'); tipEl.hidden = true; if (getComputedStyle(canvas.parentElement).position === 'static') canvas.parentElement.style.position = 'relative'; canvas.parentElement.appendChild(tipEl); }
  canvas.dataset.points = JSON.stringify(labels.map((l, i) => ({ label: l, ...Object.fromEntries(series.map((s) => [s.label, s.values[i]])) })));
  const showTip = (i: number) => { if (!tipEl) return; tipEl.hidden = false; tipEl.textContent = [labels[i], ...series.map((s) => `${s.label}: ${s.values[i].toLocaleString()}${opts.unit ? ' ' + opts.unit : ''}`)].join(' · '); tipEl.style.left = `${canvas.offsetLeft + Math.min(X(i) + 10, w - 180)}px`; tipEl.style.top = `${canvas.offsetTop + h + 4}px`; };
  canvas.onmousemove = (e) => { const r = canvas.getBoundingClientRect(); const x = e.clientX - r.left; let best = 0, bd = 1e9; labels.forEach((_, i) => { const d = Math.abs(X(i) - x); if (d < bd) { bd = d; best = i; } }); draw(best); showTip(best); };
  canvas.onmouseleave = () => { draw(); if (tipEl) tipEl.hidden = true; };
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', series.map((s) => `${s.label}: latest ${s.values[s.values.length - 1]}${opts.unit ? ' ' + opts.unit : ''}`).join('; '));
}

export const ICON: Record<string, string> = {
  home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm10 17-4.3-4.3', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  chat: 'M4 5h16v11H8l-4 4z', lab: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3', pill: 'M10.5 3.5a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7-7zM7 7l7 7', card: 'M3 6h18v12H3zM3 10h18',
  bill: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 12l2-1-2-4-2 1-2-1V5h-4v2l-2 1-2-1-2 4 2 1v2l-2 1 2 4 2-1 2 1v2h4v-2l2-1 2 1 2-4-2-1z',
  board: 'M4 4h5v16H4zM10 4h5v10h-5zM16 4h4v7h-4z', users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-4-5.6', chart: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3',
  pin: 'M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', list: 'M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1', flag: 'M5 21V4h11l-2 4 2 4H5',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14', bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
};
export const icon = (n: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[n] || ICON.list}"/></svg>`;
export const LOGO = `<svg width="34" height="34" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#0e7c86"/><path d="M14 30V11h7.5a6.5 6.5 0 0 1 0 13H14" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="28.5" cy="29" r="3.5" fill="#f2a541"/></svg>`;
