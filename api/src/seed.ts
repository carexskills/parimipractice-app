// Deterministic, fictional seed data. No real people, no PHI. Same seed => same data.
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const pick = <T>(r: () => number, arr: readonly T[]): T => arr[Math.floor(r() * arr.length)];
export function strHash(s: string) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }

export const STATES: Record<string, string> = { CA: 'California', TX: 'Texas', NY: 'New York', FL: 'Florida', IL: 'Illinois', WA: 'Washington', AZ: 'Arizona', CO: 'Colorado', GA: 'Georgia', MA: 'Massachusetts', NC: 'North Carolina', OH: 'Ohio' };
const CITY: [string, string][] = [['San Jose', 'CA'], ['Los Angeles', 'CA'], ['San Diego', 'CA'], ['Austin', 'TX'], ['Dallas', 'TX'], ['Houston', 'TX'], ['Brooklyn', 'NY'], ['Albany', 'NY'], ['Miami', 'FL'], ['Orlando', 'FL'], ['Chicago', 'IL'], ['Seattle', 'WA'], ['Spokane', 'WA'], ['Phoenix', 'AZ'], ['Denver', 'CO'], ['Atlanta', 'GA'], ['Boston', 'MA'], ['Raleigh', 'NC'], ['Columbus', 'OH'], ['Tampa', 'FL']];
const PLACE = ['Riverbend', 'Cedar Point', 'Maple Grove', 'Summit Ridge', 'Lakeshore', 'Bayfront', 'Pine Hollow', 'Brightwater', 'Stonebridge', 'Willow Creek', 'Harbor Lights', 'Golden Mesa', 'Silver Lake', 'Eastgate', 'Northfield', 'Copper Canyon', 'Meadowlark', 'Bluebonnet', 'Fairhaven', 'Crestview'];
export const SPECIALTIES = ['Primary Care', 'Pediatrics', 'Cardiology', 'Dermatology', 'Endocrinology', 'Orthopedics', 'Behavioral Health', "Women's Health", 'Neurology', 'Physical Therapy'] as const;
const FIRST_F = ['Maya', 'Olivia', 'Sofia', 'Ava', 'Isabella', 'Grace', 'Chloe', 'Aaliyah', 'Priya', 'Mei', 'Fatima', 'Lucia', 'Hannah', 'Zoe', 'Elena', 'Nora', 'Leah', 'Amara', 'Camila', 'Ruby'];
const FIRST_M = ['Daniel', 'Ethan', 'Mateo', 'Noah', 'Liam', 'Jamal', 'Arjun', 'Diego', 'Lucas', 'Omar', 'Ryan', 'Caleb', 'Hiro', 'Marcus', 'Samuel', 'Andre', 'Kevin', 'Luis', 'Owen', 'Elijah'];
const LAST = ['Thompson', 'Okafor', 'Nguyen', 'Garcia', 'Patel', 'Johnson', 'Kim', 'Rivera', 'Chen', 'Williams', 'Hernandez', 'Brooks', 'Shah', 'Martinez', 'Lopez', 'Bennett', 'Foster', 'Ramirez', 'Sullivan', 'Coleman', 'Hughes', 'Park', 'Reyes', 'Morgan', 'Ward', 'Price', 'Diaz', 'Flores', 'Ellis', 'Grant'];
export const INSURERS = ['Pioneer Health Plan', 'Northstar Mutual', 'Evergreen Care Plan', 'Keystone Benefits', 'Self-pay'];
const ALLERGIES = ['Penicillin', 'Peanuts', 'Latex', 'Sulfa drugs', 'Shellfish', 'Aspirin', 'Pollen', 'Iodine contrast'];
export const DRUGS = ['Lisinopril 10 mg', 'Metformin 500 mg', 'Atorvastatin 20 mg', 'Levothyroxine 50 mcg', 'Amlodipine 5 mg', 'Sertraline 50 mg', 'Albuterol inhaler', 'Omeprazole 20 mg', 'Losartan 50 mg', 'Gabapentin 300 mg', 'Montelukast 10 mg', 'Escitalopram 10 mg', 'Amoxicillin 500 mg', 'Ibuprofen 600 mg', 'Prednisone 10 mg'];

export interface Clinic { id: string; name: string; type: string; city: string; state: string; address: string; phone: string; hours: string; active: number; }
export interface Provider { id: string; name: string; title: string; specialty: string; clinic_id: string; languages: string; rating: number; reviews: number; accepting: number; virtual: number; bio: string; }
export interface Patient { id: string; mrn: string; first_name: string; last_name: string; dob: string; sex: string; city: string; state: string; phone: string; email: string; insurer: string; member_id: string; pcp_id: string; risk: string; last_visit: string; allergies: string; meds: string; }

export function seedClinics(): Clinic[] {
  const r = rng(11); const out: Clinic[] = [];
  CITY.forEach(([city, st], i) => {
    const hospital = i % 4 === 3; const urgent = i % 4 === 1;
    out.push({ id: `CL${String(i + 1).padStart(3, '0')}`, name: `ParimiPractice ${PLACE[i]} ${hospital ? 'Medical Center' : urgent ? 'Urgent Care' : 'Clinic'}`,
      type: hospital ? 'Network hospital' : urgent ? 'Urgent care' : 'Primary care clinic', city, state: st,
      address: `${100 + Math.floor(r() * 8800)} ${pick(r, ['Oak', 'Market', 'Main', 'Lake', 'Elm', 'Park', 'Mission', 'Grand'])} ${pick(r, ['St', 'Ave', 'Blvd', 'Way'])}`,
      phone: `(555) ${String(200 + Math.floor(r() * 700))}-${String(1000 + Math.floor(r() * 8999))}`, hours: hospital ? 'Open 24/7' : urgent ? '8 AM – 10 PM daily' : 'Mon–Fri 8 AM – 6 PM', active: 1 });
  });
  return out;
}

export function seedProviders(clinics: Clinic[]): Provider[] {
  const r = rng(23); const out: Provider[] = [];
  out.push({ id: 'PR001', name: 'Daniel Okafor', title: 'MD', specialty: 'Primary Care', clinic_id: 'CL001', languages: 'English, Spanish', rating: 4.9, reviews: 412, accepting: 1, virtual: 1, bio: 'Board-certified family physician focused on preventive care and chronic conditions.' });
  for (let i = 2; i <= 72; i++) {
    const female = r() < 0.55; const spec = SPECIALTIES[(i * 7) % SPECIALTIES.length]; const title = spec === 'Physical Therapy' ? 'DPT' : pick(r, ['MD', 'MD', 'DO', 'NP', 'PA']);
    out.push({ id: `PR${String(i).padStart(3, '0')}`, name: `${pick(r, female ? FIRST_F : FIRST_M)} ${pick(r, LAST)}`, title, specialty: spec, clinic_id: clinics[Math.floor(r() * clinics.length)].id,
      languages: pick(r, ['English', 'English, Spanish', 'English, Mandarin', 'English, Hindi', 'English, Vietnamese', 'English, Spanish, Portuguese']),
      rating: Math.round((4 + r()) * 10) / 10, reviews: Math.floor(20 + r() * 600), accepting: r() < 0.8 ? 1 : 0, virtual: r() < 0.6 ? 1 : 0, bio: `${spec} clinician at ParimiPractice with ${3 + Math.floor(r() * 25)} years of experience.` });
  }
  return out;
}

export function seedPatients(providers: Provider[], n = 1200): Patient[] {
  const r = rng(37); const out: Patient[] = []; const pcps = providers.filter((p) => p.specialty === 'Primary Care' || p.specialty === 'Pediatrics');
  for (let i = 1; i <= n; i++) {
    const female = i === 1 ? true : r() < 0.52; const first = i === 1 ? 'Maya' : pick(r, female ? FIRST_F : FIRST_M); const last = i === 1 ? 'Thompson' : pick(r, LAST);
    const [city, st] = i === 1 ? ['San Jose', 'CA'] : pick(r, CITY);
    const age = i === 1 ? 38 : 1 + Math.floor(r() * 88);
    const dob = new Date(Date.UTC(2026 - age, Math.floor(r() * 12), 1 + Math.floor(r() * 28))).toISOString().slice(0, 10);
    const allergies = i === 1 ? ['Penicillin'] : ALLERGIES.filter(() => r() < 0.12);
    const meds = i === 1 ? ['Levothyroxine 50 mcg', 'Atorvastatin 20 mg'] : DRUGS.filter(() => r() < 0.1);
    out.push({ id: `PT${String(i).padStart(5, '0')}`, mrn: `PP-${100000 + i}`, first_name: first, last_name: last, dob, sex: female ? 'F' : 'M', city, state: st,
      phone: `(555) ${String(200 + Math.floor(r() * 700))}-${String(1000 + Math.floor(r() * 8999))}`, email: `${first}.${last}${i}`.toLowerCase() + '@example.test',
      insurer: i === 1 ? 'Pioneer Health Plan' : pick(r, INSURERS), member_id: `M${Math.floor(10000000 + r() * 89999999)}`, pcp_id: i === 1 ? 'PR001' : pick(r, pcps).id,
      risk: pick(r, ['Low', 'Low', 'Low', 'Moderate', 'Moderate', 'High']), last_visit: new Date(Date.UTC(2026, 9, 31) - Math.floor(r() * 400) * 86400000).toISOString().slice(0, 10),
      allergies: JSON.stringify(allergies), meds: JSON.stringify(meds) });
  }
  return out;
}

/** Lab series are derived (not stored): deterministic per patient + test. */
export const LAB_TESTS: Record<string, { unit: string; low: number; high: number; base: number; spread: number }> = {
  'Hemoglobin A1c': { unit: '%', low: 4.0, high: 5.6, base: 5.9, spread: 0.6 },
  'LDL Cholesterol': { unit: 'mg/dL', low: 0, high: 100, base: 118, spread: 30 },
  'TSH': { unit: 'mIU/L', low: 0.4, high: 4.0, base: 2.6, spread: 1.6 },
  'Fasting Glucose': { unit: 'mg/dL', low: 70, high: 99, base: 101, spread: 14 },
  'Vitamin D': { unit: 'ng/mL', low: 30, high: 100, base: 27, spread: 12 },
};
export function labSeries(patientId: string, test: string) {
  const def = LAB_TESTS[test]; if (!def) return [];
  const r = rng(strHash(patientId + test)); const pts: any[] = []; let v = def.base;
  for (let m = 11; m >= 0; m -= 2) {
    v = Math.max(def.low * 0.6 || 0.1, v + (r() - 0.55) * def.spread * 0.5);
    const d = new Date(Date.UTC(2026, 9, 15)); d.setUTCMonth(d.getUTCMonth() - m);
    const value = Math.round(v * 10) / 10;
    pts.push({ date: d.toISOString().slice(0, 10), value, unit: def.unit, low: def.low, high: def.high, flag: value > def.high ? 'H' : value < def.low ? 'L' : '' });
  }
  return pts;
}

export function vitalsFor(patientId: string) {
  const r = rng(strHash('vitals' + patientId));
  return { bp: `${110 + Math.floor(r() * 35)}/${68 + Math.floor(r() * 22)}`, hr: 58 + Math.floor(r() * 40), temp: Math.round((97.4 + r() * 2) * 10) / 10, spo2: 94 + Math.floor(r() * 6), weightLb: 110 + Math.floor(r() * 120), heightIn: 60 + Math.floor(r() * 16), takenAt: new Date(Date.now() - Math.floor(r() * 6) * 3600000).toISOString() };
}

const REASONS = ['Annual physical', 'Follow-up: blood pressure', 'Medication review', 'Sore throat', 'Back pain', 'Lab results review', 'Diabetes check-in', 'Skin rash', 'Headaches', 'Sports physical', 'Anxiety follow-up', 'Knee pain'];
export function scheduleFor(providerId: string, clinicId: string, date: string, patients: { id: string }[]) {
  const r = rng(strHash(providerId + date)); const out: any[] = []; const now = Date.now();
  for (let slot = 0; slot < 16; slot++) {
    if (r() < 0.35) continue;
    const h = 8 + Math.floor(slot / 2), m = slot % 2 ? 30 : 0;
    const start = `${date}T${String(h).padStart(2, '0')}:${m ? '30' : '00'}:00`;
    const p = pick(r, patients); const startMs = Date.parse(start + 'Z') + 7 * 3600000; // rough US time for status realism
    const status = startMs < now - 3600000 ? 'done' : startMs < now ? pick(r, ['in-room', 'checked-in']) : 'booked';
    out.push({ id: `AP-${date.replace(/-/g, '')}-${providerId}-${slot}`, patient_id: p.id, provider_id: providerId, clinic_id: clinicId, start, type: r() < 0.3 ? 'Virtual' : 'In person', reason: pick(r, REASONS), status });
  }
  return out;
}
