// D1 access, schema migration and first-run seed.
import type { Env } from './http';
import { hashPassword } from './auth';
import { seedClinics, seedProviders, seedPatients } from './seed';

export const SEED_VERSION = 'v4';

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS user_faults (user_id TEXT NOT NULL, fault TEXT NOT NULL, created_at TEXT, PRIMARY KEY (user_id, fault));
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, patient_id TEXT, provider_id TEXT, clinic_id TEXT, locked INTEGER DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS clinics (id TEXT PRIMARY KEY, name TEXT, type TEXT, city TEXT, state TEXT, address TEXT, phone TEXT, hours TEXT, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS providers (id TEXT PRIMARY KEY, name TEXT, title TEXT, specialty TEXT, clinic_id TEXT, languages TEXT, rating REAL, reviews INTEGER, accepting INTEGER, virtual INTEGER, bio TEXT);
CREATE TABLE IF NOT EXISTS patients (id TEXT PRIMARY KEY, mrn TEXT, first_name TEXT, last_name TEXT, dob TEXT, sex TEXT, city TEXT, state TEXT, phone TEXT, email TEXT, insurer TEXT, member_id TEXT, pcp_id TEXT, risk TEXT, last_visit TEXT, allergies TEXT, meds TEXT);
CREATE TABLE IF NOT EXISTS appointments (id TEXT PRIMARY KEY, patient_id TEXT, provider_id TEXT, clinic_id TEXT, start TEXT, type TEXT, reason TEXT, status TEXT, joined_at TEXT, created_at TEXT);
CREATE INDEX IF NOT EXISTS ix_appt_provider ON appointments (provider_id, start);
CREATE INDEX IF NOT EXISTS ix_appt_patient ON appointments (patient_id, start);
CREATE TABLE IF NOT EXISTS schedule_days (provider_id TEXT, date TEXT, PRIMARY KEY (provider_id, date));
CREATE TABLE IF NOT EXISTS otp_challenges (id TEXT PRIMARY KEY, user_id TEXT, code TEXT, expires_at INTEGER, attempts INTEGER DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS mailbox (id TEXT PRIMARY KEY, to_email TEXT, subject TEXT, body TEXT, code TEXT, created_at TEXT);
CREATE INDEX IF NOT EXISTS ix_mail_to ON mailbox (to_email, created_at);
CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, patient_id TEXT, sender TEXT, sender_role TEXT, body TEXT, visible_at TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS prescriptions (id TEXT PRIMARY KEY, patient_id TEXT, provider_id TEXT, drug TEXT, sig TEXT, quantity INTEGER, refills INTEGER, status TEXT, pharmacy TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS insurance_cards (id TEXT PRIMARY KEY, patient_id TEXT, side TEXT, filename TEXT, size INTEGER, mime TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS bills (id TEXT PRIMARY KEY, patient_id TEXT, description TEXT, amount_cents INTEGER, status TEXT, service_date TEXT, paid_at TEXT, payment_ref TEXT);
CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, patient_id TEXT, author TEXT, author_role TEXT, kind TEXT, body TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS lab_orders (id TEXT PRIMARY KEY, patient_id TEXT, provider_id TEXT, panel TEXT, priority TEXT, status TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS referrals (id TEXT PRIMARY KEY, patient_id TEXT, provider_id TEXT, hospital_id TEXT, specialty TEXT, reason TEXT, urgency TEXT, status TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, actor TEXT, role TEXT, action TEXT, target TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS flags (key TEXT PRIMARY KEY, enabled INTEGER, variant TEXT, rollout INTEGER, description TEXT, updated_at TEXT);
`;

export const nowIso = () => new Date().toISOString();
export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

export async function all<T = any>(env: Env, sql: string, ...params: unknown[]): Promise<T[]> {
  const r = await env.DB.prepare(sql).bind(...params).all<T>();
  return (r.results ?? []) as T[];
}
export async function one<T = any>(env: Env, sql: string, ...params: unknown[]): Promise<T | null> {
  return (await env.DB.prepare(sql).bind(...params).first<T>()) ?? null;
}
export async function run(env: Env, sql: string, ...params: unknown[]) { return env.DB.prepare(sql).bind(...params).run(); }

export async function insertMany(env: Env, table: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]); const per = Math.max(1, Math.floor(99 / cols.length)); const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < rows.length; i += per) {
    const chunk = rows.slice(i, i + per);
    const sql = `INSERT OR IGNORE INTO ${table} (${cols.join(',')}) VALUES ${chunk.map(() => `(${cols.map(() => '?').join(',')})`).join(',')}`;
    stmts.push(env.DB.prepare(sql).bind(...chunk.flatMap((r) => cols.map((c) => r[c] as any))));
  }
  for (let i = 0; i < stmts.length; i += 40) await env.DB.batch(stmts.slice(i, i + 40));
}

export async function audit(env: Env, actor: string, role: string, action: string, target: string, detail = '') {
  await run(env, 'INSERT INTO audit (at, actor, role, action, target, detail) VALUES (?,?,?,?,?,?)', nowIso(), actor, role, action, target, detail);
}

let ready: Promise<void> | null = null; let checkedDay = '';
export async function ensureDb(env: Env) {
  if (!ready) ready = migrateAndSeed(env).catch((e) => { ready = null; throw e; });
  await ready;
  // Training sandbox: demo records are restored once per UTC day so "today's" visit always exists.
  const today = new Date().toISOString().slice(0, 10);
  if (checkedDay !== today) {
    const d = await one<{ v: string }>(env, "SELECT v FROM meta WHERE k = 'demo_day'");
    if (d?.v !== today) { await run(env, "INSERT OR REPLACE INTO meta (k, v) VALUES ('demo_day', ?)", today); if (d) await seedDemoRecords(env, true); }
    checkedDay = today;
  }
}

async function migrateAndSeed(env: Env) {
  await env.DB.batch(SCHEMA.split(';').map((s) => s.trim()).filter(Boolean).map((s) => env.DB.prepare(s)));
  // Inspect columns before ALTER so existing and fresh databases both migrate safely.
  for (const [table, column, definition] of [
    ['appointments', 'copay_cents', 'INTEGER'],
    ['patients', 'plan', "TEXT NOT NULL DEFAULT 'Silver'"],
  ]) {
    const columns = await all<{ name: string }>(env, `PRAGMA table_info(${table})`);
    if (!columns.some((c) => c.name === column)) await run(env, `ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
  // Record IDs were renamed from CX- to PP- with the ParimiPractice rebrand; migrate any existing rows in place.
  await run(env, "UPDATE patients SET mrn = 'PP-' || substr(mrn, 4) WHERE mrn LIKE 'CX-%'");
  const v = await one<{ v: string }>(env, "SELECT v FROM meta WHERE k='seed_version'");
  if (v?.v === SEED_VERSION) return;
  const clinics = seedClinics(); const providers = seedProviders(clinics); const patients = seedPatients(providers);
  await insertMany(env, 'clinics', clinics as any);
  await insertMany(env, 'providers', providers as any);
  await insertMany(env, 'patients', patients as any);
  await insertMany(env, 'patients', [{
    ...patients[0], id: 'PT-SILVER', mrn: 'PP-SILVER', first_name: 'Sam', last_name: 'Rivera',
    email: 'silver@parimipractice.test', plan: 'Silver',
  }]);
  const t = nowIso();
  const demo = [
    { id: 'U-SILVER', email: 'silver@parimipractice.test', pw: 'Silver@123', name: 'Sam Rivera', role: 'patient', patient_id: 'PT-SILVER', provider_id: null, clinic_id: 'CL001' },
    { id: 'U-PATIENT', email: 'patient@parimipractice.test', pw: 'Patient@123', name: 'Maya Thompson', role: 'patient', patient_id: 'PT00001', provider_id: null, clinic_id: 'CL001' },
    { id: 'U-DOCTOR', email: 'doctor@parimipractice.test', pw: 'Doctor@123', name: 'Dr. Daniel Okafor', role: 'doctor', patient_id: null, provider_id: 'PR001', clinic_id: 'CL001' },
    { id: 'U-NURSE', email: 'nurse@parimipractice.test', pw: 'Nurse@123', name: 'Grace Liu, RN', role: 'nurse', patient_id: null, provider_id: 'PR001', clinic_id: 'CL001' },
    { id: 'U-DESK', email: 'frontdesk@parimipractice.test', pw: 'Desk@123', name: 'Luis Romero', role: 'frontdesk', patient_id: null, provider_id: 'PR001', clinic_id: 'CL001' },
    { id: 'U-ADMIN', email: 'admin@parimipractice.test', pw: 'Admin@123', name: 'Priya Nair', role: 'admin', patient_id: null, provider_id: null, clinic_id: null },
    { id: 'U-LOCKED', email: 'locked@parimipractice.test', pw: 'Locked@123', name: 'Locked Account', role: 'patient', patient_id: 'PT00002', provider_id: null, clinic_id: 'CL001', locked: 1 },
  ];
  const users: any[] = [];
  for (const u of demo) users.push({ id: u.id, email: u.email, password_hash: await hashPassword(u.pw, 'parimipractice-seed-' + u.id), name: u.name, role: u.role, patient_id: u.patient_id, provider_id: u.provider_id, clinic_id: u.clinic_id, locked: (u as any).locked ?? 0, created_at: t });
  // staff directory (for the admin users page)
  providers.slice(1, 25).forEach((p, i) => users.push({ id: `U-STAFF${i}`, email: `${p.name.split(' ')[0].toLowerCase()}.${p.id.toLowerCase()}@parimipractice.test`, password_hash: 'disabled', name: `${p.title === 'MD' || p.title === 'DO' ? 'Dr. ' : ''}${p.name}`, role: i % 5 === 4 ? 'nurse' : 'doctor', patient_id: null, provider_id: p.id, clinic_id: p.clinic_id, locked: 0, created_at: t }));
  await insertMany(env, 'users', users);
  await seedDemoRecords(env);
  await insertMany(env, 'flags', [
    { key: 'portal_banner', enabled: 1, variant: 'split', rollout: 50, description: 'A/B test: patient home banner copy (A = flu shots, B = annual physical).', updated_at: t },
    { key: 'virtual_visits', enabled: 1, variant: 'on', rollout: 100, description: 'Patients can join video visits from the portal.', updated_at: t },
    { key: 'new_booking_flow', enabled: 0, variant: 'off', rollout: 0, description: 'Two-step booking with insurance check (beta).', updated_at: t },
    { key: 'ai_visit_notes', enabled: 0, variant: 'off', rollout: 10, description: 'Draft visit notes for providers (pilot clinics only).', updated_at: t },
  ]);
  await insertMany(env, 'audit', [
    { at: t, actor: 'system', role: 'system', action: 'seed', target: 'database', detail: `Seeded ${patients.length} patients, ${providers.length} providers, ${clinics.length} locations` },
  ] as any);
  await run(env, "INSERT OR REPLACE INTO meta (k, v) VALUES ('seed_version', ?)", SEED_VERSION);
}

/** Demo patient's records (appointments, messages, prescriptions, bills). Re-run by POST /api/admin/reset-demo. */
export async function seedDemoRecords(env: Env, reset = false) {
  const t = nowIso();
  if (reset) {
    await run(env, 'DELETE FROM user_faults');
    const tables = ['appointments', 'messages', 'prescriptions', 'bills', 'insurance_cards', 'notes', 'lab_orders', 'referrals'];
    await env.DB.batch(tables.map((tb) => env.DB.prepare(`DELETE FROM ${tb} WHERE patient_id = ?`).bind('PT00001')));
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET locked = 0 WHERE id IN ('U-PATIENT','U-DOCTOR','U-NURSE','U-DESK','U-ADMIN')"),
      env.DB.prepare("UPDATE users SET locked = 1 WHERE id = 'U-LOCKED'"),
      env.DB.prepare("UPDATE users SET role = 'patient' WHERE id = 'U-PATIENT'"), env.DB.prepare("UPDATE users SET role = 'doctor' WHERE id = 'U-DOCTOR'"),
      env.DB.prepare("UPDATE users SET role = 'nurse' WHERE id = 'U-NURSE'"),
      env.DB.prepare("UPDATE users SET locked = 0, role = 'auditor' WHERE id = 'U-AUDITOR'"), env.DB.prepare("UPDATE users SET locked = 0, role = 'doctor' WHERE id = 'U-DOCTOR-TOTP'"), env.DB.prepare("UPDATE users SET role = 'frontdesk' WHERE id = 'U-DESK'"),
      env.DB.prepare("UPDATE flags SET enabled = 1, variant = 'split', rollout = 50 WHERE key = 'portal_banner'"),
      env.DB.prepare("DELETE FROM clinics WHERE id NOT LIKE 'CL0%'"), env.DB.prepare("DELETE FROM providers WHERE id LIKE 'PR-%'"),
      env.DB.prepare("DELETE FROM users WHERE patient_id LIKE 'PT%-%'"), env.DB.prepare("DELETE FROM patients WHERE id LIKE 'PT%-%'"), env.DB.prepare("UPDATE clinics SET active = 1"),
    ]);
  }
  const day = (d: number, h: number) => { const x = new Date(); x.setUTCDate(x.getUTCDate() + d); return `${x.toISOString().slice(0, 10)}T${String(h).padStart(2, '0')}:00:00`; };
  await insertMany(env, 'appointments', [
    { id: 'AP-DEMO-1', patient_id: 'PT00001', provider_id: 'PR001', clinic_id: 'CL001', start: day(0, 16), type: 'Virtual', reason: 'Lab results review', status: 'booked', joined_at: null, created_at: t },
    { id: 'AP-DEMO-2', patient_id: 'PT00001', provider_id: 'PR014', clinic_id: 'CL002', start: day(9, 10), type: 'In person', reason: 'Skin check', status: 'booked', joined_at: null, created_at: t },
    { id: 'AP-DEMO-3', patient_id: 'PT00001', provider_id: 'PR001', clinic_id: 'CL001', start: day(-21, 9), type: 'In person', reason: 'Annual physical', status: 'done', joined_at: null, created_at: t },
    { id: 'AP-DEMO-4', patient_id: 'PT00001', provider_id: 'PR003', clinic_id: 'CL004', start: day(-75, 11), type: 'In person', reason: 'Cardiology consult', status: 'done', joined_at: null, created_at: t },
    { id: 'AP-DEMO-5', patient_id: 'PT00001', provider_id: 'PR001', clinic_id: 'CL001', start: day(-140, 15), type: 'Virtual', reason: 'Thyroid follow-up', status: 'done', joined_at: null, created_at: t },
  ]);
  await insertMany(env, 'messages', [
    { id: 'MSG-1', patient_id: 'PT00001', sender: 'Dr. Daniel Okafor', sender_role: 'doctor', body: 'Hi Maya, your recent labs are in. Your A1c is slightly above range; let’s review at your visit today.', visible_at: day(-1, 14), created_at: day(-1, 14) },
    { id: 'MSG-2', patient_id: 'PT00001', sender: 'Maya Thompson', sender_role: 'patient', body: 'Thanks, doctor. Should I keep taking the thyroid medicine at the same dose?', visible_at: day(-1, 15), created_at: day(-1, 15) },
    { id: 'MSG-3', patient_id: 'PT00001', sender: 'Grace Liu, RN', sender_role: 'nurse', body: 'Yes, same dose for now. Dr. Okafor will confirm at your appointment.', visible_at: day(-1, 16), created_at: day(-1, 16) },
  ]);
  await insertMany(env, 'prescriptions', [
    { id: 'RX-1001', patient_id: 'PT00001', provider_id: 'PR001', drug: 'Levothyroxine 50 mcg', sig: '1 tablet by mouth every morning', quantity: 90, refills: 2, status: 'Active', pharmacy: 'ParimiPractice Pharmacy – San Jose', created_at: day(-140, 15) },
    { id: 'RX-1002', patient_id: 'PT00001', provider_id: 'PR001', drug: 'Atorvastatin 20 mg', sig: '1 tablet by mouth at bedtime', quantity: 30, refills: 0, status: 'Active', pharmacy: 'ParimiPractice Pharmacy – San Jose', created_at: day(-21, 9) },
    { id: 'RX-1003', patient_id: 'PT00001', provider_id: 'PR003', drug: 'Amoxicillin 500 mg', sig: '1 capsule 3 times daily for 7 days', quantity: 21, refills: 0, status: 'Completed', pharmacy: 'ParimiPractice Pharmacy – San Jose', created_at: day(-75, 11) },
  ]);
  await insertMany(env, 'bills', [
    { id: 'BL-5001', patient_id: 'PT00001', description: 'Annual physical – copay', amount_cents: 2500, status: 'Due', service_date: day(-21, 9).slice(0, 10), paid_at: null, payment_ref: null },
    { id: 'BL-5002', patient_id: 'PT00001', description: 'Lab panel (lipid, A1c, TSH)', amount_cents: 8640, status: 'Due', service_date: day(-20, 9).slice(0, 10), paid_at: null, payment_ref: null },
    { id: 'BL-5003', patient_id: 'PT00001', description: 'Cardiology consult – coinsurance', amount_cents: 12000, status: 'Paid', service_date: day(-75, 11).slice(0, 10), paid_at: day(-60, 10), payment_ref: 'PAY-SEED' },
  ]);
}
