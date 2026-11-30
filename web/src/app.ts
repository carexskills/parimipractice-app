// Shell, router, live notifications, chaos panel.
import { cx, esc, $, R, session, icon, LOGO, chaos, saveChaos, toast, initials, User, installStyles, api } from './core';
import { chaosPanelExtras, privacyBanner } from './extras';
import { t, getLang, setLang } from './i18n';

export type Render = (el: HTMLElement, params: Record<string, string>) => void | Promise<void>;
export interface RouteDef { path: string; roles: User['role'][] | 'public' | 'any'; title: string; render: Render; shell?: boolean; nav?: { section: string; icon: string } }
const routes: RouteDef[] = [];
export const addRoute = (r: RouteDef) => routes.push(r);

let cleanups: (() => void)[] = [];
/** Register a cleanup (intervals, observers) that runs when the user navigates away. */
export const onLeave = (fn: () => void) => cleanups.push(fn);

export function homeFor(role: User['role']) { return role === 'patient' ? '#/patient/home' : role === 'admin' ? '#/admin/overview' : role === 'auditor' ? '#/audit/access-log' : '#/provider/schedule'; }

function match(hash: string) {
  const path = hash.replace(/^#/, '').split('?')[0] || '/';
  for (const r of routes) {
    const keys: string[] = []; const re = new RegExp('^' + r.path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    const m = path.match(re); if (m) { const params: Record<string, string> = {}; keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1]))); return { r, params }; }
  }
  return null;
}

let leaveGuard: (() => boolean) | null = null; let shownHash = '';
/** A page with unsaved work can veto in-app navigation (return false to stay). Cleared on every route change. */
export const setLeaveGuard = (fn: (() => boolean) | null) => { leaveGuard = fn; };

export async function navigate() {
  if (leaveGuard && shownHash && location.hash !== shownHash) {
    if (!leaveGuard()) { history.replaceState(null, '', shownHash); return; }
  }
  leaveGuard = null; shownHash = location.hash;
  cleanups.forEach((f) => { try { f(); } catch { /* ignore */ } }); cleanups = [];
  document.querySelectorAll('[data-overlay]').forEach((n) => n.remove());
  const user = session.user; const root = $('app');
  if (!location.hash || location.hash === '#/' || location.hash === '#') { location.replace(user ? homeFor(user.role) : '#/login'); return; }
  const m = match(location.hash);
  if (!m) { renderShellOr(root, null, t('Page not found'), (el) => { el.innerHTML = `<div class="${cx('card pad')}"><h2>Page not found</h2><p class="${cx('muted')}">That page does not exist. <a href="#/">Go home</a></p></div>`; }); return; }
  const { r, params } = m;
  if (r.roles !== 'public' && !user) { sessionStorage.setItem('parimipractice.after', location.hash); location.replace('#/login'); return; }
  if (Array.isArray(r.roles) && user && !r.roles.includes(user.role)) {
    renderShellOr(root, user, 'Access denied', (el) => { el.innerHTML = `<div class="${cx('card pad')}" role="alert"><h2>403 · Access denied</h2><p class="${cx('muted')}">Your role (<b>${esc(user.role)}</b>) cannot open this page. Every denied attempt is written to the audit log.</p><a class="${cx('btn primary')}" href="${homeFor(user.role)}">Back to my home</a></div>`; });
    return;
  }
  document.title = `${t(r.title)} · ParimiPractice`;
  if (r.shell === false) { root.innerHTML = ''; await r.render(root, params); return; }
  renderShellOr(root, user, t(r.title), (el) => r.render(el, params));
}

function renderShellOr(root: HTMLElement, user: User | null, title: string, body: Render) {
  if (!user) {
    root.innerHTML = `<div class="${cx('public')}"><a class="${cx('brand')}" href="#/login" style="color:var(--ink);padding:0 0 16px">${LOGO}<span>ParimiPractice<small style="color:var(--muted)">${t('app.tag')}</small></span></a><main id="main"></main>${footer()}</div>`;
    body($('main'), {}); bindFooter(); return;
  }
  const navItems = routes.filter((r) => r.nav && (r.roles === 'any' || (Array.isArray(r.roles) && r.roles.includes(user.role))));
  const order = ['nav.sec.care', 'nav.sec.clinical', 'nav.sec.ops', 'nav.sec.account', 'nav.sec.training'];
  const sections: Record<string, RouteDef[]> = {}; order.forEach((o) => navItems.filter((r) => r.nav!.section === o).forEach((r) => (sections[o] ??= []).push(r)));
  const cur = location.hash.split('?')[0]; const ids = R('bell', 'menu', 'signout', 'en', 'es', 'notif');
  root.innerHTML = `<a href="#main" class="${cx('skip')}" data-skip>Skip to main content</a><div class="${cx('shell')}">
    <aside class="${cx('side')}" aria-label="Main navigation"><a class="${cx('brand')}" href="${homeFor(user.role)}">${LOGO}<span>ParimiPractice<small>${t('app.tag')}</small></span></a>
      <nav class="${cx('nav')}">${Object.entries(sections).map(([s, items]) => `<div class="${cx('navlabel')}">${t(s)}</div>${items.map((r) => `<a href="#${r.path}" ${cur === '#' + r.path || (r.path !== '/' && cur.startsWith('#' + r.path + '/')) ? 'aria-current="page"' : ''}>${icon(r.nav!.icon)}<span>${t(r.title)}</span></a>`).join('')}`).join('')}</nav>
      <div class="${cx('sidefoot')}">ParimiPractice Network · 20 locations · 12 states<br>v1.0.0 · fictional data</div></aside>
    <div class="${cx('main')}">
      <header class="${cx('top')}"><h1>${esc(title)}</h1>
        <div class="${cx('lang')}" role="group" aria-label="Language"><button id="${ids.en}" aria-pressed="${getLang() === 'en'}">EN</button><button id="${ids.es}" aria-pressed="${getLang() === 'es'}">ES</button></div>
        <button class="${cx('iconbtn')}" id="${ids.bell}" aria-label="Notifications" aria-haspopup="true">${icon('bell')}<span class="${cx('dot')}" hidden></span></button>
        <div class="${cx('user')}"><span class="${cx('avatar')}" aria-hidden="true">${esc(initials(user.name))}</span><div class="${cx('hide-sm')}"><b>${esc(user.name)}</b><span>${t('role.' + user.role)}</span></div>
          <button class="${cx('btn sm ghost')}" id="${ids.signout}">${t('common.signout')}</button></div>
      </header>
      <main class="${cx('content')}" id="main" tabindex="-1"></main>${footer()}
    </div></div><div id="${ids.notif}"></div>`;
  $(ids.en).onclick = () => { setLang('en'); navigate(); };
  $(ids.es).onclick = () => { setLang('es'); navigate(); };
  $(ids.signout).onclick = () => { if (confirm('Sign out of ParimiPractice?')) { session.clear(); toast('You have been signed out.'); location.hash = '#/login'; } };
  startNotifications(user, $(ids.bell), $(ids.notif));
  startIdleTimer();
  bindFooter();
  body($('main'), {});
}

// Live notifications: a websocket-like stream, simulated with a timer (each event arrives at a random moment).
function startNotifications(user: User, bell: HTMLElement, panelHost: HTMLElement) {
  const items: { at: Date; text: string }[] = JSON.parse(sessionStorage.getItem('parimipractice.notifs') || '[]').map((x: any) => ({ ...x, at: new Date(x.at) }));
  let unread = Number(sessionStorage.getItem('parimipractice.unread') || 0);
  const dot = bell.querySelector('span')!;
  const pool = user.role === 'patient'
    ? ['New message from your care team', 'Lab result available: Lipid panel', 'Reminder: video visit today at 4:00 PM', 'Your refill is ready for pickup', 'New statement available']
    : user.role === 'admin' ? ['Clinic CL007 wait time above 20 min', 'Claims batch #4471 submitted', 'New provider onboarding request', 'Nightly backup completed', 'Spike in 429s from scheduling API']
    : ['Patient checked in: room 3', 'Lab result received: CBC (stat)', 'Refill request needs review', 'Referral accepted by ParimiPractice Golden Mesa Medical Center', 'Message from front desk'];
  const paint = () => { dot.hidden = unread === 0; dot.textContent = String(unread); sessionStorage.setItem('parimipractice.unread', String(unread)); sessionStorage.setItem('parimipractice.notifs', JSON.stringify(items.slice(0, 20))); };
  paint();
  let timer = 0; const schedule = () => { timer = window.setTimeout(() => { items.unshift({ at: new Date(), text: pool[Math.floor(Math.random() * pool.length)] }); unread++; paint(); schedule(); }, 8000 + Math.random() * 12000); };
  schedule(); onLeave(() => clearTimeout(timer));
  bell.onclick = () => {
    if (panelHost.innerHTML) { panelHost.innerHTML = ''; return; }
    unread = 0; paint();
    panelHost.innerHTML = `<div class="${cx('card')}" style="position:fixed;right:24px;top:62px;width:340px;z-index:50" role="region" aria-label="Notifications"><div class="${cx('cardhead')}"><h3>Notifications</h3><span class="${cx('live')}">Live</span></div>
      <div class="${cx('feed')}">${items.length ? items.slice(0, 12).map((n) => `<div class="${cx('feeditem')}"><time>${n.at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</time><span>${esc(n.text)}</span></div>`).join('') : `<div class="${cx('empty')}">No notifications yet</div>`}</div></div>`;
  };
}

function footer() {
  const ids = (window as any).__footIds = R('chaos', 'chaosPanel', 'chaosOpen');
  return `<footer class="${cx('foot')}"><span class="${cx('disclaimer')}"><b>${t('footer.disclaimer')}</b> All names and data are fictional. No PHI.</span>
    <a href="#/challenges">${t('nav.challenges')}</a>
    <label class="${cx('switch')}"><input type="checkbox" role="switch" id="${ids.chaos}" ${chaos.on ? 'checked' : ''} aria-describedby="${ids.chaosOpen}"> ${t('chaos.label')}</label>
    <button class="${cx('btn sm')}" id="${ids.chaosOpen}" aria-expanded="false">Chaos settings</button><span id="${ids.chaosPanel}"></span></footer>`;
}
function bindFooter() {
  const ids = (window as any).__footIds; const box = $(ids.chaos) as HTMLInputElement; if (!box) return;
  box.onchange = () => { chaos.on = box.checked; saveChaos(); toast(chaos.on ? 'Chaos mode ON: APIs now fail at random (500 / 429).' : 'Chaos mode OFF.', chaos.on ? 'err' : 'ok'); };
  const openBtn = $(ids.chaosOpen);
  openBtn.onclick = () => {
    const host = $(ids.chaosPanel);
    if (host.innerHTML) { host.innerHTML = ''; openBtn.setAttribute('aria-expanded', 'false'); return; }
    openBtn.setAttribute('aria-expanded', 'true'); const p = R('err', 'rl', 'lat', 'rid', 'done'); const ex = chaosPanelExtras();
    host.innerHTML = `<div class="${cx('card chaospanel')}" role="dialog" aria-label="Chaos settings"><h3>Chaos settings</h3><p class="${cx('muted small')}">Applied to every API call as request headers. Sign-in endpoints are never broken.</p>
      <div class="${cx('stack')}"><div class="${cx('field')}"><label for="${p.err}">HTTP 500 rate: <output>${chaos.err}</output>%</label><input type="range" id="${p.err}" min="0" max="60" step="5" value="${chaos.err}"></div>
      <div class="${cx('field')}"><label for="${p.rl}">HTTP 429 rate: <output>${chaos.rl}</output>%</label><input type="range" id="${p.rl}" min="0" max="60" step="5" value="${chaos.rl}"></div>
      <label class="${cx('switch teal')}"><input type="checkbox" id="${p.lat}" ${chaos.latency ? 'checked' : ''}> Random latency (0.5–4 s)</label>
      <label class="${cx('switch teal')}"><input type="checkbox" id="${p.rid}" ${chaos.randomIds ? 'checked' : ''}> Random IDs and class names (reloads)</label>
      ${ex.html}
      <section><h3>Product bugs (fault injection)</h3><p class="${cx('muted small')}">Real product defects, for your account only. Reset daily.</p>
      ${[['copay', 'BUG-COPAY: Silver copay charged as $25.00'], ['mfa-resend', 'BUG-MFA-RESEND: Resend code sends nothing']].map(([fault, label]) => `<label class="${cx('switch teal')}"><input type="checkbox" role="switch" data-fault="${fault}" disabled> ${label}</label>`).join('')}</section>
      <button class="${cx('btn primary')}" id="${p.done}">Done</button></div></div>`;
    const switches = host.querySelectorAll<HTMLInputElement>('[data-fault]');
    if (session.user) void api('GET', '/me/faults').then((d) => {
      switches.forEach((input) => {
        input.checked = d.faults.includes(input.dataset.fault); input.disabled = false;
        input.onchange = async () => {
          const on = input.checked; input.disabled = true;
          try {
            await api('PUT', '/me/faults', { fault: input.dataset.fault, on });
            const name = input.dataset.fault === 'copay' ? 'BUG-COPAY' : 'BUG-MFA-RESEND';
            toast(on ? `${name} is ON for your account.` : `${name} is OFF.`);
          } catch (e: any) { input.checked = !on; toast(e.message, 'err'); }
          finally { input.disabled = false; }
        };
      });
    }).catch((e: any) => toast(e.message, 'err'));
    const sync = (inp: HTMLInputElement, key: 'err' | 'rl') => (inp.oninput = () => { (chaos as any)[key] = +inp.value; inp.previousElementSibling!.querySelector('output')!.textContent = inp.value; saveChaos(); });
    sync($(p.err) as HTMLInputElement, 'err'); sync($(p.rl) as HTMLInputElement, 'rl');
    ($(p.lat) as HTMLInputElement).onchange = (e) => { chaos.latency = (e.target as HTMLInputElement).checked; saveChaos(); };
    ($(p.rid) as HTMLInputElement).onchange = (e) => { chaos.randomIds = (e.target as HTMLInputElement).checked; saveChaos(); location.reload(); };
    ($(ex.ids.anim) as HTMLSelectElement).onchange = (e) => { chaos.anim = (e.target as HTMLSelectElement).value as any; saveChaos(); installStyles(); };
    ($(ex.ids.banner) as HTMLInputElement).onchange = (e) => { chaos.banner = (e.target as HTMLInputElement).checked; saveChaos(); if (chaos.banner) { localStorage.removeItem('parimipractice.privacy'); privacyBanner(); } };
    ($(ex.ids.campaign) as HTMLInputElement).onchange = (e) => { chaos.campaign = (e.target as HTMLInputElement).checked; saveChaos(); };
    $(p.done).onclick = () => { host.innerHTML = ''; openBtn.setAttribute('aria-expanded', 'false'); };
  };
}

// Idle sign-out (HIPAA-style automatic logoff): 15 minutes without activity.
let idleTimer = 0; let idleBound = false;
function startIdleTimer() {
  // 15 minutes idle → signed out. From minute 13 a warning dialog counts down (Section 6 Clock API). ?idleMinutes=N shortens it for demos.
  const q = new URLSearchParams(location.search).get('idleMinutes') || new URLSearchParams(location.hash.split('?')[1] || '').get('idleMinutes');
  const total = Math.max(1, Math.min(60, Number(q) || 15)) * 60000; const warnAt = total - Math.min(120000, total / 2);
  const signOut = () => { closeIdleWarning(); if (!session.user) return; session.clear(); location.hash = '#/login'; setTimeout(() => toast(`You were signed out after ${Math.round(total / 60000)} minutes of inactivity.`), 300); };
  const reset = () => { if (idleWarnOpen) return; clearTimeout(idleTimer); clearTimeout(idleWarnTimer); idleTimer = window.setTimeout(signOut, total); idleWarnTimer = window.setTimeout(() => { if (session.user) openIdleWarning(Date.now() + (total - warnAt), () => { closeIdleWarning(); reset(); }, signOut); }, warnAt); };
  idleReset = reset;
  if (!idleBound) { ['click', 'keydown', 'mousemove', 'scroll'].forEach((ev) => window.addEventListener(ev, () => idleReset(), { passive: true })); idleBound = true; }
  reset();
  document.querySelector('[data-skip]')?.addEventListener('click', (e) => { e.preventDefault(); ($('main') as HTMLElement)?.focus(); });
}

// ---------- idle sign-out warning ----------
let idleWarnTimer = 0; let idleWarnOpen = false; let idleReset: () => void = () => undefined; let idleTick = 0;
function closeIdleWarning() { idleWarnOpen = false; clearInterval(idleTick); document.querySelector('[data-idle-warning]')?.remove(); }
function openIdleWarning(deadline: number, stay: () => void, out: () => void) {
  closeIdleWarning(); idleWarnOpen = true;
  const ids = R('h', 'p', 'stay', 'out'); const el = document.createElement('div'); el.dataset.idleWarning = ''; el.className = cx('modal');
  el.innerHTML = `<div class="${cx('modalpanel')}" role="alertdialog" aria-modal="true" aria-labelledby="${ids.h}" aria-describedby="${ids.p}" style="width:440px"><div class="${cx('stack')}"><h2 id="${ids.h}">Are you still there?</h2>
    <p id="${ids.p}">For your security, you will be signed out in <b data-testid="idle-countdown">2:00</b>.</p><div class="${cx('row')}"><button class="${cx('btn primary')}" id="${ids.stay}">Stay signed in</button><button class="${cx('btn')}" id="${ids.out}">Sign out now</button></div></div></div>`;
  document.body.appendChild(el); ($(ids.stay) as HTMLElement).focus();
  const paint = () => { const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000)); const n = el.querySelector('[data-testid=idle-countdown]'); if (n) n.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  paint(); idleTick = window.setInterval(paint, 1000);
  $(ids.stay).onclick = stay; $(ids.out).onclick = out;
}
