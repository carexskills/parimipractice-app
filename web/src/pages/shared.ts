// Shared booking helpers (dialog flow and booking_v2 page).
import { cx, api, load, skel } from '../core';
import { slotReleaseOn, releaseNote } from './s6w';
export const nextWeekdayShared = () => { const d = new Date(); do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6); return d.toISOString().slice(0, 10); };
export function slotPickerShared(host: HTMLElement, providerId: string, date: string, onPick: (start: string) => void) {
  host.innerHTML = `<div class="${cx('slots')}" aria-busy="true">${Array.from({ length: 8 }, () => skel(36)).join('')}</div><p class="${cx('muted small')}"><span class="${cx('spinner')}"></span> Checking live availability…</p>`;
  load(host, () => api('GET', `/providers/${providerId}/slots?date=${date}`), (d) => {
    if (!d.slots.length) { host.innerHTML = `<p class="${cx('muted')}">No clinic hours on this day. Pick a weekday.</p>`; return; }
    if (slotReleaseOn() && releaseNote(date, d.clinicTimezone || 'America/Los_Angeles', d.timezoneLabel || 'Pacific Time')) {
      // Opt-in midnight release: every time is locked until 00:00 clinic time, 14 days before the visit day; re-checked every second.
      const tz = d.clinicTimezone || 'America/Los_Angeles', lbl = d.timezoneLabel || 'Pacific Time';
      host.innerHTML = `<div class="${cx('slots')}" role="group" aria-label="Available times" data-timezone="${tz}">${d.slots.map((s: any) => `<button type="button" class="${cx('slot')}" disabled aria-disabled="true">${s.label}</button>`).join('')}</div><p class="${cx('muted small')}" role="status" aria-label="Slot release" data-testid="slot-release">${releaseNote(date, tz, lbl)}</p>`;
      const t = window.setInterval(() => { if (!host.isConnected) { clearInterval(t); return; } const n = releaseNote(date, tz, lbl); if (!n) { clearInterval(t); slotPickerShared(host, providerId, date, onPick); } else { const p = host.querySelector('[data-testid=slot-release]'); if (p) p.textContent = n; } }, 1000);
      return;
    }
    host.innerHTML = `<div class="${cx('slots')}" role="group" aria-label="Available times" data-timezone="${d.clinicTimezone || 'America/Los_Angeles'}">${d.slots.map((s: any) => `<button type="button" class="${cx('slot')}" data-start="${s.start}" data-start-iso="${s.startIso || ''}" aria-pressed="false" ${s.available ? '' : 'disabled aria-disabled="true"'}>${s.label}</button>`).join('')}</div><p class="${cx('muted small')}" data-testid="slot-timezone">Times shown in clinic time: ${d.timezoneLabel || 'Pacific Time'} (${d.clinicTimezone || 'America/Los_Angeles'}).</p>`;
    host.querySelectorAll<HTMLButtonElement>('button[data-start]').forEach((b) => (b.onclick = () => { host.querySelectorAll('button[data-start]').forEach((x) => x.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); onPick(b.dataset.start!); }));
  }, '');
}

