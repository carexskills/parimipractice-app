// Section 4 API helpers: clinic time zones for slots, blood-pressure history (canvas chart data layer).
import { rng, strHash } from './seed';

const TZ: Record<string, string> = { AZ: 'America/Phoenix', CA: 'America/Los_Angeles', WA: 'America/Los_Angeles', CO: 'America/Denver', IL: 'America/Chicago', TX: 'America/Chicago', FL: 'America/New_York', GA: 'America/New_York', MA: 'America/New_York', NC: 'America/New_York', NY: 'America/New_York', OH: 'America/New_York' };
const TZ_NAME: Record<string, string> = { 'America/Phoenix': 'Mountain Time (Arizona)', 'America/Los_Angeles': 'Pacific Time', 'America/Denver': 'Mountain Time', 'America/Chicago': 'Central Time', 'America/New_York': 'Eastern Time' };
export const clinicTz = (state?: string | null) => TZ[state ?? ''] ?? 'America/Los_Angeles';
export const tzName = (tz: string) => TZ_NAME[tz] ?? tz;

function offsetMin(tz: string, ms: number) {
  const s = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
  const m = s.match(/GMT([+-])(\d{1,2}):?(\d{2})?/); if (!m) return 0;
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}
/** '2026-11-03T08:00:00' wall-clock time in tz → '2026-11-03T08:00:00-06:00'. */
export function withOffset(tz: string, local: string) {
  const asUtc = Date.parse(local + 'Z'); const o = offsetMin(tz, asUtc - offsetMin(tz, asUtc) * 60000);
  const a = Math.abs(o); return `${local}${o < 0 ? '-' : '+'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

/** 12 monthly blood-pressure readings ending today; the last one matches the chart's current vitals (latestBp "128/82"). */
export function bpHistory(patientId: string, latestBp: string) {
  const r = rng(strHash('bp' + patientId)); const [ls, ld] = latestBp.split('/').map(Number);
  const out: { date: string; systolic: number; diastolic: number; pulse: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); if (i === 0) d.setUTCDate(new Date().getUTCDate());
    const drift = i * (r() < 0.5 ? 1 : 0.6);
    out.push({ date: d.toISOString().slice(0, 10), systolic: i === 0 ? ls : Math.round(ls + drift + (r() - 0.5) * 14), diastolic: i === 0 ? ld : Math.round(ld + drift / 2 + (r() - 0.5) * 8), pulse: 60 + Math.floor(r() * 30) });
  }
  return out;
}
