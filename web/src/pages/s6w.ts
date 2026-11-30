// Section 6 (Clock API) widgets: visit reminder on Home, midnight slot release (opt-in) for the slot picker.
import { cx, esc } from '../core';
import { onLeave } from '../app';

/** Home: a reminder that appears 60 minutes before the next visit and counts down (driven by Date.now(), so page.clock controls it). */
export function visitReminder(host: HTMLElement, a: any) {
  const start = Date.parse(a.start); const what = a.type === 'Virtual' ? 'video visit' : 'visit';
  const paint = () => {
    if (!host.isConnected) return; const mins = Math.ceil((start - Date.now()) / 60000);
    if (mins > 60 || mins < -15) { host.innerHTML = ''; return; }
    host.innerHTML = `<div class="${cx('alert info')}" role="status" aria-label="Visit reminder" data-testid="visit-reminder" style="margin-top:12px">${mins > 0 ? `Reminder: your ${what} with ${esc(a.provider_name)} starts in ${mins} minute${mins === 1 ? '' : 's'}.` : `Your ${what} with ${esc(a.provider_name)} is starting now.`}${a.type === 'Virtual' ? ` <a href="#/patient/visit/${esc(a.id)}">Join now</a>` : ''}</div>`;
  };
  paint(); const t = window.setInterval(paint, 15000); onLeave(() => clearInterval(t));
}

/** Opt-in (?slotRelease=midnight, or localStorage parimipractice.slotRelease=midnight): a day's times open 14 days ahead at 00:00 clinic time. */
export const slotReleaseOn = () => { try { return new URLSearchParams(location.search).get('slotRelease') === 'midnight' || new URLSearchParams(location.hash.split('?')[1] || '').get('slotRelease') === 'midnight' || localStorage.getItem('parimipractice.slotRelease') === 'midnight'; } catch { return false; } };
function offsetMin(tz: string, ms: number) {
  const s = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
  const m = s.match(/GMT([+-])(\d{1,2}):?(\d{2})?/); return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
}
/** Instant (ms) of 00:00 clinic time on the day 14 days before `date` (YYYY-MM-DD). */
export function releaseAt(date: string, tz: string) {
  const d = new Date(date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 14); const wall = d.getTime();
  return wall - offsetMin(tz, wall - offsetMin(tz, wall) * 60000) * 60000;
}
export function releaseNote(date: string, tz: string, tzLabel: string) {
  const at = releaseAt(date, tz); const left = at - Date.now(); if (left <= 0) return '';
  const h = Math.floor(left / 3600000), m = Math.ceil((left % 3600000) / 60000);
  const day = new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  const rel = new Date(at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: tz });
  return `Times for ${day} open at 12:00 AM ${tzLabel} on ${rel} (in ${h ? `${h} h ` : ''}${m} min).`;
}
