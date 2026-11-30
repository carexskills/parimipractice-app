// Section 5 API helpers: nearest clinic (geolocation), documents (real multi-file upload), admin claims (CSV totals).
import { Env } from './http';
import { run, all } from './db';
import { rng, strHash, pick } from './seed';

const COORDS: Record<string, [number, number]> = { 'San Jose': [37.3382, -121.8863], 'Los Angeles': [34.0522, -118.2437], 'San Diego': [32.7157, -117.1611], Austin: [30.2672, -97.7431], Dallas: [32.7767, -96.797], Houston: [29.7604, -95.3698], Brooklyn: [40.6782, -73.9442], Albany: [42.6526, -73.7562], Miami: [25.7617, -80.1918], Orlando: [28.5383, -81.3792], Chicago: [41.8781, -87.6298], Seattle: [47.6062, -122.3321], Spokane: [47.6588, -117.426], Phoenix: [33.4484, -112.074], Denver: [39.7392, -104.9903], Atlanta: [33.749, -84.388], Boston: [42.3601, -71.0589], Raleigh: [35.7796, -78.6382], Columbus: [39.9612, -82.9988], Tampa: [27.9506, -82.4572] };
const miles = (a: [number, number], b: [number, number]) => { const R = 3958.8, r = Math.PI / 180; const dl = (b[0] - a[0]) * r, dn = (b[1] - a[1]) * r; const h = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
export function nearest(clinics: any[], lat: number, lng: number, limit = 3) {
  return clinics.filter((c) => c.active !== 0 && COORDS[c.city]).map((c) => ({ id: c.id, name: c.name, type: c.type, city: c.city, state: c.state, address: c.address, phone: c.phone, distanceMiles: Math.round(miles([lat, lng], COORDS[c.city]) * 10) / 10 }))
    .sort((a, b) => a.distanceMiles - b.distanceMiles).slice(0, limit);
}

let docsReady = false;
export async function docsTable(env: Env) {
  if (docsReady) return;
  await run(env, 'CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, mime TEXT NOT NULL, sha256 TEXT NOT NULL, created_at TEXT NOT NULL)');
  docsReady = true;
}
export const DOC_TYPES = ['application/pdf', 'image/png', 'image/jpeg'];
export const DOC_MAX = 5 * 1024 * 1024;
export async function sha256Hex(buf: ArrayBuffer) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((b) => b.toString(16).padStart(2, '0')).join(''); }

const PAYERS = ['Pioneer Health Plan', 'Northstar Mutual', 'Evergreen Care Plan', 'Keystone Benefits'];
const CPT = [['99213', 'Office visit, established patient', 13500], ['99214', 'Office visit, moderate complexity', 19500], ['99203', 'New patient visit', 16800], ['80053', 'Comprehensive metabolic panel', 4200], ['85025', 'Complete blood count', 2900], ['83036', 'Hemoglobin A1c', 3800], ['93000', 'Electrocardiogram', 7400], ['99442', 'Telehealth visit, 11-20 min', 9800]] as const;
/** 120 deterministic claims (PP-CLM-00001 …); totals are computed from the same rows the CSV exports. */
export function claims(status?: string | null) {
  const r = rng(strHash('claims-v1')); const out: any[] = []; const base = Date.UTC(2026, 8, 1);
  for (let i = 1; i <= 120; i++) {
    const [code, desc, billed] = pick(r, CPT); const st = r() < 0.62 ? 'Paid' : r() < 0.6 ? 'Pending' : 'Denied';
    const paid = st === 'Paid' ? Math.round(billed * (0.55 + r() * 0.3)) : 0; const patient = st === 'Paid' ? Math.round((billed - paid) * (0.2 + r() * 0.3)) : 0;
    out.push({ id: `PP-CLM-${String(i).padStart(5, '0')}`, serviceDate: new Date(base + Math.floor(r() * 60) * 86400000).toISOString().slice(0, 10), patientMrn: `PP-${String(100001 + Math.floor(r() * 1200))}`, payer: pick(r, PAYERS), cpt: code, description: desc, status: st, billedCents: billed, paidCents: paid, patientCents: patient });
  }
  const items = status ? out.filter((c) => c.status.toLowerCase() === status.toLowerCase()) : out;
  const totals = items.reduce((t, c) => ({ count: t.count + 1, billedCents: t.billedCents + c.billedCents, paidCents: t.paidCents + c.paidCents, patientCents: t.patientCents + c.patientCents }), { count: 0, billedCents: 0, paidCents: 0, patientCents: 0 });
  return { items, totals };
}
