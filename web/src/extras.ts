// Opt-in UI hazards for the timing lectures (all OFF by default; see README "UI hazard switches").
// Privacy-notice banner (?banner=on), random flu-shot campaign modal (?campaign=on), animation speed (?anim=slow|off).
import { cx, R, $, chaos, session, motionMs } from './core';

const PRIVACY_KEY = 'parimipractice.privacy';

/** Privacy notice: a region pinned over the bottom of every page until "Accept" (remembered in localStorage). */
export function privacyBanner() {
  if (!chaos.banner || localStorage.getItem(PRIVACY_KEY) || document.querySelector('[data-privacy]')) return;
  const ids = R('ph', 'accept', 'manage', 'prefs', 'save');
  const el = document.createElement('section'); el.className = cx('privacy'); el.dataset.privacy = '';
  el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Privacy notice');
  el.innerHTML = `<div style="flex:1;min-width:260px"><h2 id="${ids.ph}">We value your privacy</h2><p>ParimiPractice uses cookies and similar storage to keep you signed in, remember your language and measure how the portal is used. This is a fictional training app: nothing is tracked.</p><div id="${ids.prefs}"></div></div>
    <div class="${cx('pbtns')}"><button type="button" class="${cx('btn')}" id="${ids.manage}" aria-expanded="false">Manage</button><button type="button" class="${cx('btn primary')}" id="${ids.accept}">Accept</button></div>`;
  document.body.appendChild(el);
  const dismiss = (value: string) => {
    localStorage.setItem(PRIVACY_KEY, value);
    el.removeAttribute('role'); el.setAttribute('aria-hidden', 'true'); el.classList.add(...cx('p-out').split(' '));
    setTimeout(() => el.remove(), motionMs(300));
  };
  $(ids.accept).onclick = () => dismiss('accepted');
  $(ids.manage).onclick = () => {
    const host = $(ids.prefs); const b = $(ids.manage);
    if (host.innerHTML) { host.innerHTML = ''; b.setAttribute('aria-expanded', 'false'); return; }
    b.setAttribute('aria-expanded', 'true');
    host.innerHTML = `<fieldset><legend>Privacy preferences</legend><label><input type="checkbox" checked disabled> Strictly necessary</label><label><input type="checkbox" name="analytics"> Analytics</label><label><input type="checkbox" name="personalisation"> Personalisation</label>
      <button type="button" class="${cx('btn sm')}" id="${ids.save}">Save preferences</button></fieldset>`;
    $(ids.save).onclick = () => dismiss('custom');
  };
}

// Flu-shot campaign: a modal that pops up 1-4 s after you land on a patient page, at most once per page load.
let campaignShown = false; let campaignTimer = 0;
const onPatientPage = () => /^#\/patient\//.test(location.hash) && session.user?.role === 'patient';
function showCampaign() {
  campaignTimer = 0;
  if (campaignShown || !chaos.campaign) return;
  if (!onPatientPage()) return;
  campaignShown = true;
  const ids = R('ch', 'cd', 'no', 'go');
  const wrap = document.createElement('div'); wrap.className = cx('campaign'); wrap.dataset.campaign = '';
  wrap.innerHTML = `<div class="${cx('campaignpanel')}" role="dialog" aria-modal="true" aria-labelledby="${ids.ch}" aria-describedby="${ids.cd}"><div class="${cx('art')}" aria-hidden="true">💉</div>
    <h2 id="${ids.ch}">Flu shots are here</h2><p id="${ids.cd}" class="${cx('muted')}">Protect yourself and your family this season. Walk in at any ParimiPractice clinic, or book a time that suits you. Most plans cover it at no cost.</p>
    <div class="${cx('row')}" style="justify-content:flex-end;margin-top:16px"><button type="button" class="${cx('btn')}" id="${ids.no}">Not now</button><button type="button" class="${cx('btn primary')}" id="${ids.go}">Find a flu shot</button></div></div>`;
  document.body.appendChild(wrap);
  const close = () => {
    if (!wrap.isConnected || wrap.classList.contains(cx('c-out'))) return;
    document.removeEventListener('keydown', onKey);
    const panel = wrap.firstElementChild!; panel.removeAttribute('role'); wrap.setAttribute('aria-hidden', 'true');
    wrap.classList.add(...cx('c-out').split(' ')); setTimeout(() => wrap.remove(), motionMs(250));
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  $(ids.no).onclick = close;
  $(ids.go).onclick = () => { close(); location.hash = '#/patient/find?q=flu'; };
  ($(ids.no) as HTMLElement).focus();
}
function armCampaign() {
  if (campaignShown || campaignTimer || !chaos.campaign || !onPatientPage()) return;
  campaignTimer = window.setTimeout(showCampaign, 1000 + Math.random() * 3000);
}

export function startHazards() {
  privacyBanner(); armCampaign();
  window.addEventListener('hashchange', () => { privacyBanner(); armCampaign(); });
}

/** Extra Chaos-panel rows (rendered inside the "Chaos settings" dialog). */
export function chaosPanelExtras() {
  const p = R('anim', 'banner', 'campaign');
  const html = `<div class="${cx('field')}"><label for="${p.anim}">Animation speed</label><select class="${cx('select')}" id="${p.anim}">${[['normal', 'Normal'], ['slow', 'Slow'], ['off', 'Off']].map(([v, l]) => `<option value="${v}" ${chaos.anim === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <label class="${cx('switch teal')}"><input type="checkbox" id="${p.banner}" ${chaos.banner ? 'checked' : ''}> Privacy notice banner</label>
      <label class="${cx('switch teal')}"><input type="checkbox" id="${p.campaign}" ${chaos.campaign ? 'checked' : ''}> Random campaign pop-up</label>`;
  return { html, ids: p };
}

// ---------- feature flag booking_v2 (one-page booking form instead of the dialog) ----------
// Forced per test: cookie pp_flags=booking_v2:on|off, or URL ?flags=booking_v2:on|off (search or hash query).
// booking_v2:random gives a 50/50 variant per browser session. No cookie / no param = off (the original dialog).
export function flagValue(name: string): 'on' | 'off' {
  const src = [new URLSearchParams(location.search).get('flags') || '', new URLSearchParams(location.hash.split('?')[1] || '').get('flags') || '', decodeURIComponent((document.cookie.match(/(?:^|;\s*)pp_flags=([^;]*)/) || [])[1] || '')].join(';');
  const m = src.match(new RegExp(name + '[:=](on|off|random)'));
  let v: 'on' | 'off' = 'off';
  if (m?.[1] === 'on') v = 'on';
  else if (m?.[1] === 'random') { const k = 'parimipractice.flag.' + name; let s = sessionStorage.getItem(k) as 'on' | 'off' | null; if (s !== 'on' && s !== 'off') { s = Math.random() < 0.5 ? 'on' : 'off'; sessionStorage.setItem(k, s); } v = s; }
  document.documentElement.dataset[name.replace(/_(\w)/g, (_, c) => c.toUpperCase())] = v;
  return v;
}
export const bookingV2 = () => flagValue('booking_v2') === 'on';

// ---------- Section 9: accessibility "fixed build" (opt-in) ----------
// By default the app ships three real, findable axe violations (WCAG 2 AA): low-contrast muted text (color-contrast),
// the patient grid's scroll body without a row group (aria-required-children) and the live audit feed that scrolls but
// cannot be focused (scrollable-region-focusable). ?a11y=fixed (saved; ?a11y=default undoes it) applies the fixes, so a
// learner can scan, "fix", and re-run. Nothing changes unless the switch is on.
export const a11yFixed = () => {
  const q = new URLSearchParams(location.search).get('a11y'); if (q === 'fixed' || q === 'default') localStorage.setItem('parimipractice.a11y', q);
  return localStorage.getItem('parimipractice.a11y') === 'fixed';
};
export function startA11y() {
  if (!a11yFixed()) return;
  document.documentElement.dataset.a11y = 'fixed';
  const s = document.createElement('style'); s.textContent = 'html:root{--muted:#536477;--grn:#166534;--blu:#1d4ed8;--av-l:32%}'; document.head.appendChild(s);
  const fix = () => {
    document.querySelectorAll('[role=grid] > :not([role=row]):not([role=rowgroup])').forEach((e) => e.setAttribute('role', 'rowgroup'));
    document.querySelectorAll('[id^="feed-"]').forEach((e) => { if (!e.hasAttribute('tabindex')) { e.setAttribute('tabindex', '0'); if (!e.getAttribute('aria-label')) e.setAttribute('aria-label', 'Live activity feed'); } });
  };
  fix(); new MutationObserver(fix).observe(document.body, { childList: true, subtree: true });
}
