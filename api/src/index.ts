// ParimiPractice API — Cloudflare Worker entry. REST over /api/*, static SPA for everything else.
import { Env, HttpError, json, body, need, readChaos, chaosGate } from './http';
import { Claims, Role, signJwt, verifyJwt, checkPassword, hashPassword, requireRole, otpCode } from './auth';
import { ensureDb, all, one, run, insertMany, audit, nowIso, newId, seedDemoRecords } from './db';
import { LAB_TESTS, labSeries, vitalsFor, scheduleFor, DRUGS, SPECIALTIES, strHash } from './seed';
import { assistantStream, queueSocket, directory, auditHistory, eligibility } from './live';
import { clinicTz, tzName, withOffset, bpHistory } from './s4';
import { nearest, docsTable, DOC_TYPES, DOC_MAX, sha256Hex, claims } from './s5';
import { openapi } from './openapi';
import { TOTP_USERS, totpOk, ensureS7Accounts, readCookie, sessionCookie, clearSessionCookie, SESSION_COOKIE } from './s7';

const DEFAULT_SECRET = 'parimipractice-training-secret-change-me'; // training only; production reads JWT_SECRET
type Ctx = { req: Request; env: Env; url: URL; params: Record<string, string>; user: Claims | null };
type Handler = (c: Ctx) => Promise<Response> | Response;
const routes: { method: string; pattern: string; re: RegExp; keys: string[]; h: Handler; minLatency?: number }[] = [];
function route(method: string, pattern: string, h: Handler, minLatency?: number) {
  const keys: string[] = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, pattern, re, keys, h, minLatency });
}
const ok = (data: unknown, status = 200) => json(status, data);
const today = () => new Date().toISOString().slice(0, 10);
const bugOn = (req: Request, name: string) => (req.headers.get('x-parimipractice-bug') || '').split(',').map((x) => x.trim()).includes(name);
async function faultOn(req: Request, env: Env, userId: string, fault: string) {
  return bugOn(req, fault) || !!(await one(env, 'SELECT fault FROM user_faults WHERE user_id = ? AND fault = ?', userId, fault));
}
async function visitCopay(req: Request, env: Env, userId: string) {
  const copayCents = await faultOn(req, env, userId, 'copay') ? 2500 : 1500;
  return { plan: 'Silver', visitType: 'Standard visit', copayCents, copay: '$' + (copayCents / 100).toFixed(2) };
}
const isStaff = (r: Role) => r === 'doctor' || r === 'nurse' || r === 'frontdesk' || r === 'admin';

async function patientScope(c: Ctx, patientId?: string | null): Promise<string> {
  const u = requireRole(c.user);
  if (u.role === 'patient') return u.pid as string;
  need(patientId, 400, 'patient_required', 'patientId is required.');
  return patientId as string;
}

// ---------- health + auth ----------
route('GET', '/api/health', async ({ env }) => {
  const p = await one<{ n: number }>(env, 'SELECT COUNT(*) AS n FROM patients');
  return ok({ ok: true, service: 'parimipractice-api', version: '1.0.0', db: 'd1', patients: p?.n ?? 0, time: nowIso() });
});

route('POST', '/api/auth/login', async ({ req, env }) => {
  const b = await body<{ email?: string; password?: string }>(req);
  const email = String(b.email ?? '').trim().toLowerCase();
  need(email && b.password, 400, 'missing_fields', 'Email and password are required.');
  const ip = 'h' + strHash((req.headers.get('cf-connecting-ip') ?? 'unknown') + 'parimipractice').toString(36); // hashed: the demo admin login is public
  const fails = await one<{ n: number }>(env, "SELECT COUNT(*) AS n FROM audit WHERE action = 'login.failed' AND actor = ? AND detail = ? AND at > ?", email, 'ip ' + ip, new Date(Date.now() - 15 * 60000).toISOString());
  if ((fails?.n ?? 0) >= 5) throw new HttpError(429, 'too_many_attempts', 'Too many failed sign-ins. Try again in 15 minutes.', { retryAfter: 900 });
  const u = await one<any>(env, 'SELECT * FROM users WHERE email = ?', email);
  if (!u || u.password_hash === 'disabled' || !(await checkPassword(String(b.password), u.password_hash))) {
    await audit(env, email, 'anonymous', 'login.failed', 'auth', 'ip ' + ip);
    throw new HttpError(401, 'invalid_credentials', 'Email or password is incorrect.');
  }
  if (u.locked) throw new HttpError(423, 'account_locked', 'This account is locked. Contact your clinic administrator.');
  const id = newId('CH'); const code = otpCode();
  if (TOTP_USERS[u.id]) { // Section 7: this provider signs in with an authenticator app (TOTP), not an email code
    await run(env, 'INSERT INTO otp_challenges (id, user_id, code, expires_at, attempts, created_at) VALUES (?,?,?,?,0,?)', id, u.id, 'totp', Date.now() + 5 * 60000, nowIso());
    return ok({ mfaRequired: true, challengeId: id, issuedAt: nowIso(), channel: 'totp', destination: 'your authenticator app', expiresIn: 300 });
  }
  await run(env, 'INSERT INTO otp_challenges (id, user_id, code, expires_at, attempts, created_at) VALUES (?,?,?,?,0,?)', id, u.id, code, Date.now() + 5 * 60000, nowIso());
  await run(env, 'INSERT INTO mailbox (id, to_email, subject, body, code, created_at) VALUES (?,?,?,?,?,?)', newId('MAIL'), u.email, 'Your ParimiPractice sign-in code',
    `Your ParimiPractice verification code is ${code}. It expires in 5 minutes. If you did not try to sign in, contact support.`, code, new Date(Date.now() + 1500 + Math.random() * 2500).toISOString());
  return ok({ mfaRequired: true, challengeId: id, issuedAt: nowIso(), channel: 'email', destination: u.email.replace(/^(.).*(@.*)$/, '$1•••$2'), expiresIn: 300 });
});

route('POST', '/api/auth/resend', async ({ req, env }) => {
  const b = await body<{ challengeId?: string }>(req);
  const ch = await one<any>(env, 'SELECT c.*, u.email FROM otp_challenges c JOIN users u ON u.id = c.user_id WHERE c.id = ?', b.challengeId ?? '');
  need(ch, 404, 'challenge_not_found', 'Sign-in session not found. Start again.');
  need(!TOTP_USERS[ch.user_id], 409, 'totp_no_resend', 'This account uses an authenticator app. Open the app for a fresh code.');
  if (await faultOn(req, env, ch.user_id, 'mfa-resend')) return ok({ resent: true, expiresIn: 300, issuedAt: nowIso() });
  const code = otpCode();
  await run(env, 'UPDATE otp_challenges SET code = ?, expires_at = ?, attempts = 0 WHERE id = ?', code, Date.now() + 5 * 60000, ch.id);
  await run(env, 'INSERT INTO mailbox (id, to_email, subject, body, code, created_at) VALUES (?,?,?,?,?,?)', newId('MAIL'), ch.email, 'Your new ParimiPractice sign-in code', `Your new ParimiPractice verification code is ${code}. It expires in 5 minutes.`, code, new Date(Date.now() + 1200).toISOString());
  return ok({ resent: true, expiresIn: 300, issuedAt: nowIso() });
});

route('POST', '/api/auth/verify', async ({ req, env }) => {
  const b = await body<{ challengeId?: string; code?: string }>(req);
  const ch = await one<any>(env, 'SELECT * FROM otp_challenges WHERE id = ?', b.challengeId ?? '');
  need(ch, 404, 'challenge_not_found', 'Sign-in session not found. Start again.');
  need(ch.attempts < 5, 429, 'too_many_attempts', 'Too many wrong codes. Request a new code.');
  need(Date.now() < ch.expires_at, 410, 'otp_expired', 'That code has expired. Request a new one.');
  const good = TOTP_USERS[ch.user_id] ? await totpOk(env.PARIMIPRACTICE_TOTP_SECRET || TOTP_USERS[ch.user_id], String(b.code ?? '')) : String(b.code ?? '') === ch.code;
  if (!good) {
    await run(env, 'UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?', ch.id);
    throw new HttpError(401, 'otp_invalid', 'That code is not correct.', { attemptsLeft: 4 - ch.attempts });
  }
  await run(env, 'DELETE FROM otp_challenges WHERE id = ?', ch.id);
  const u = await one<any>(env, 'SELECT * FROM users WHERE id = ?', ch.user_id);
  const token = await signJwt({ sub: u.id, role: u.role, name: u.name, email: u.email, pid: u.patient_id, prov: u.provider_id, clinic: u.clinic_id }, env.JWT_SECRET || DEFAULT_SECRET);
  await audit(env, u.name, u.role, 'login.success', 'auth', TOTP_USERS[u.id] ? 'MFA verified (authenticator app)' : 'MFA verified');
  const out = { token, tokenType: 'Bearer', expiresIn: 8 * 3600, user: { id: u.id, name: u.name, email: u.email, role: u.role, patientId: u.patient_id, providerId: u.provider_id, clinicId: u.clinic_id } };
  if ((req.headers.get('x-parimipractice-session') || '').toLowerCase() === 'cookie') { // Section 7 opt-in: also set an HttpOnly session cookie
    const ttl = Math.max(10, Math.min(8 * 3600, Number(req.headers.get('x-parimipractice-session-ttl')) || 8 * 3600));
    return json(200, out, { 'set-cookie': sessionCookie(ttl < 8 * 3600 ? await signJwt({ sub: u.id, role: u.role, name: u.name, email: u.email, pid: u.patient_id, prov: u.provider_id, clinic: u.clinic_id }, env.JWT_SECRET || DEFAULT_SECRET, ttl) : token, ttl) });
  }
  return ok(out);
});

route('POST', '/api/auth/signup', async ({ req, env }) => {
  const b = await body<any>(req);
  const email = String(b.email ?? '').trim().toLowerCase();
  need(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 422, 'invalid_email', 'Enter a valid email address.');
  need(String(b.password ?? '').length >= 8 && /\d/.test(b.password) && /[A-Z]/.test(b.password), 422, 'weak_password', 'Password needs 8+ characters, a number and a capital letter.');
  need(b.firstName && b.lastName && b.dob, 422, 'missing_fields', 'First name, last name and date of birth are required.');
  need(b.acceptTerms === true, 422, 'terms_required', 'Accept the terms to continue.');
  need(!(await one(env, 'SELECT id FROM users WHERE email = ?', email)), 409, 'email_taken', 'An account with this email already exists.');
  const n = await one<{ n: number }>(env, 'SELECT COUNT(*) AS n FROM patients');
  const pid = `PT${String((n?.n ?? 1200) + 1).padStart(5, '0')}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  await run(env, 'INSERT INTO patients (id, mrn, first_name, last_name, dob, sex, city, state, phone, email, insurer, member_id, pcp_id, risk, last_visit, allergies, meds) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    pid, `PP-${200000 + Math.floor(Math.random() * 99999)}`, b.firstName, b.lastName, b.dob, b.sex ?? 'U', b.city ?? '', b.state ?? 'CA', b.phone ?? '', email, b.insurer ?? 'Self-pay', '', 'PR001', 'Low', '', '[]', '[]');
  const uid = newId('U');
  await run(env, 'INSERT INTO users (id, email, password_hash, name, role, patient_id, clinic_id, locked, created_at) VALUES (?,?,?,?,?,?,?,0,?)', uid, email, await hashPassword(b.password), `${b.firstName} ${b.lastName}`, 'patient', pid, 'CL001', nowIso());
  await audit(env, `${b.firstName} ${b.lastName}`, 'patient', 'signup', pid);
  return ok({ created: true, userId: uid, patientId: pid }, 201);
});

route('GET', '/api/openapi.json', ({ url }) => ok(openapi(routes, url.origin))); // Section 8/14: machine-readable API description
route('GET', '/api/auth/me', ({ user }) => ok({ user: requireRole(user) }));
route('POST', '/api/auth/logout', () => json(200, { signedOut: true }, { 'set-cookie': clearSessionCookie() })); // Section 7: clears the opt-in session cookie

// Dev mailbox (Mailpit-style): the OTP inbox the UI panel and tests read.
route('GET', '/api/dev/mailbox', async ({ env, url }) => {
  const email = (url.searchParams.get('email') ?? '').toLowerCase();
  need(email, 400, 'email_required', 'email query parameter is required.');
  const msgs = await all(env, 'SELECT id, to_email AS "to", subject, body, code, created_at AS receivedAt FROM mailbox WHERE to_email = ? AND created_at <= ? ORDER BY created_at DESC LIMIT 10', email, nowIso());
  return ok({ messages: msgs });
});

// ---------- directory ----------
route('GET', '/api/clinics', async ({ env, url, user }) => {
  requireRole(user);
  const q = `%${url.searchParams.get('q') ?? ''}%`; const st = url.searchParams.get('state') ?? ''; const type = url.searchParams.get('type') ?? '';
  return ok({ items: await all(env, "SELECT * FROM clinics WHERE (name LIKE ? OR city LIKE ?) AND (? = '' OR state = ?) AND (? = '' OR type = ?) ORDER BY state, city", q, q, st, st, type, type) });
});
route('POST', '/api/clinics', async ({ req, env, user }) => {
  const u = requireRole(user, 'admin'); const b = await body<any>(req);
  need(b.name && b.city && b.state && b.type, 422, 'missing_fields', 'Name, type, city and state are required.');
  const id = newId('CL');
  await run(env, 'INSERT INTO clinics (id, name, type, city, state, address, phone, hours, active) VALUES (?,?,?,?,?,?,?,?,1)', id, b.name, b.type, b.city, b.state, b.address ?? '', b.phone ?? '', b.hours ?? 'Mon–Fri 8 AM – 6 PM');
  await audit(env, u.name, u.role, 'clinic.create', id, b.name);
  return ok(await one(env, 'SELECT * FROM clinics WHERE id = ?', id), 201);
});
route('PATCH', '/api/clinics/:id', async ({ req, env, user, params }) => {
  const u = requireRole(user, 'admin'); const b = await body<any>(req);
  need(await one(env, 'SELECT id FROM clinics WHERE id = ?', params.id), 404, 'not_found', 'Location not found.');
  if (b.active !== undefined) await run(env, 'UPDATE clinics SET active = ? WHERE id = ?', b.active ? 1 : 0, params.id);
  if (b.name) await run(env, 'UPDATE clinics SET name = ? WHERE id = ?', b.name, params.id);
  await audit(env, u.name, u.role, b.active === false ? 'clinic.deactivate' : 'clinic.update', params.id);
  return ok(await one(env, 'SELECT * FROM clinics WHERE id = ?', params.id));
});

route('DELETE', '/api/clinics/:id', async ({ env, user, params }) => { // Section 7: test-data cleanup; demo clinics (CL0xx) are protected
  const u = requireRole(user, 'admin');
  need(await one(env, 'SELECT id FROM clinics WHERE id = ?', params.id), 404, 'not_found', 'Location not found.');
  need(!/^CL0/.test(params.id), 409, 'demo_clinic', 'Demo clinics cannot be deleted. Only locations created through the API can.');
  await run(env, 'DELETE FROM clinics WHERE id = ?', params.id);
  await audit(env, u.name, u.role, 'clinic.delete', params.id);
  return ok({ deleted: true, id: params.id });
});

route('GET', '/api/providers', async ({ env, url, user }) => {
  requireRole(user);
  const s = url.searchParams; const page = Math.max(1, +(s.get('page') ?? 1)); const size = Math.min(50, Math.max(1, +(s.get('size') ?? 10)));
  const q = `%${s.get('q') ?? ''}%`; const spec = s.get('specialty') ?? ''; const st = s.get('state') ?? ''; const virt = s.get('virtual') === '1' ? 1 : 0; const clinic = s.get('clinicId') ?? '';
  const where = "WHERE (p.name LIKE ? OR p.specialty LIKE ? OR c.city LIKE ?) AND (? = '' OR p.specialty = ?) AND (? = '' OR c.state = ?) AND (? = 0 OR p.virtual = 1) AND (? = '' OR p.clinic_id = ?)";
  const args = [q, q, q, spec, spec, st, st, virt, clinic, clinic];
  const total = await one<{ n: number }>(env, `SELECT COUNT(*) AS n FROM providers p JOIN clinics c ON c.id = p.clinic_id ${where}`, ...args);
  const items = await all(env, `SELECT p.*, c.name AS clinic_name, c.city, c.state, c.type AS clinic_type FROM providers p JOIN clinics c ON c.id = p.clinic_id ${where} ORDER BY p.rating DESC, p.id LIMIT ? OFFSET ?`, ...args, size, (page - 1) * size);
  return ok({ page, size, total: total?.n ?? 0, hasMore: page * size < (total?.n ?? 0), items });
});
route('POST', '/api/providers', async ({ req, env, user }) => {
  const u = requireRole(user, 'admin'); const b = await body<any>(req);
  need(b.name && b.specialty && b.clinicId, 422, 'missing_fields', 'Name, specialty and location are required.');
  const id = newId('PR');
  await run(env, 'INSERT INTO providers (id, name, title, specialty, clinic_id, languages, rating, reviews, accepting, virtual, bio) VALUES (?,?,?,?,?,?,5,0,1,?,?)', id, b.name, b.title ?? 'MD', b.specialty, b.clinicId, b.languages ?? 'English', b.virtual ? 1 : 0, b.bio ?? '');
  await audit(env, u.name, u.role, 'provider.create', id, b.name);
  return ok(await one(env, 'SELECT * FROM providers WHERE id = ?', id), 201);
});
route('PATCH', '/api/providers/:id', async ({ req, env, user, params }) => {
  const u = requireRole(user, 'admin'); const b = await body<any>(req);
  if (b.accepting !== undefined) await run(env, 'UPDATE providers SET accepting = ? WHERE id = ?', b.accepting ? 1 : 0, params.id);
  await audit(env, u.name, u.role, 'provider.update', params.id, JSON.stringify(b));
  return ok(await one(env, 'SELECT * FROM providers WHERE id = ?', params.id));
});
route('GET', '/api/providers/:id/slots', async ({ env, url, user, params }) => {
  requireRole(user);
  const date = url.searchParams.get('date') ?? today();
  need(/^\d{4}-\d{2}-\d{2}$/.test(date), 400, 'bad_date', 'date must be YYYY-MM-DD.');
  const booked = new Set((await all<{ start: string }>(env, "SELECT start FROM appointments WHERE provider_id = ? AND start LIKE ? AND status != 'cancelled'", params.id, date + '%')).map((r) => r.start));
  const tz = clinicTz((await one<{ state: string }>(env, 'SELECT c.state FROM providers p JOIN clinics c ON c.id = p.clinic_id WHERE p.id = ?', params.id))?.state);
  const r = strHash(params.id + date); const dow = new Date(date + 'T12:00:00Z').getUTCDay();
  const slots: any[] = [];
  if (dow !== 0 && dow !== 6) for (let i = 0; i < 18; i++) {
    const h = 8 + Math.floor(i / 2), m = i % 2 ? '30' : '00'; const start = `${date}T${String(h).padStart(2, '0')}:${m}:00`;
    const taken = booked.has(start) || ((r >> i) & 3) === 0;
    slots.push({ start, startIso: withOffset(tz, start), label: `${((h + 11) % 12) + 1}:${m} ${h < 12 ? 'AM' : 'PM'}`, available: !taken });
  }
  return ok({ providerId: params.id, date, timezone: 'America/Los_Angeles', clinicTimezone: tz, timezoneLabel: tzName(tz), slots });
}, 1500);

route('GET', '/api/me/faults', async ({ env, user }) => {
  const u = requireRole(user);
  return ok({ faults: (await all<{ fault: string }>(env, 'SELECT fault FROM user_faults WHERE user_id = ? ORDER BY fault', u.sub)).map((r) => r.fault) });
});
route('PUT', '/api/me/faults', async ({ req, env, user }) => {
  const u = requireRole(user); const b = await body<{ fault?: string; on?: boolean }>(req);
  need((b.fault === 'copay' || b.fault === 'mfa-resend') && typeof b.on === 'boolean', 422, 'invalid_fault', 'Choose a supported fault and a boolean on value.');
  if (b.on) await run(env, 'INSERT OR IGNORE INTO user_faults (user_id, fault, created_at) VALUES (?,?,?)', u.sub, b.fault, nowIso());
  else await run(env, 'DELETE FROM user_faults WHERE user_id = ? AND fault = ?', u.sub, b.fault);
  return ok({ faults: (await all<{ fault: string }>(env, 'SELECT fault FROM user_faults WHERE user_id = ? ORDER BY fault', u.sub)).map((r) => r.fault) });
});
route('GET', '/api/copay', async ({ req, env, url, user }) => {
  const u = requireRole(user, 'patient');
  need(['In person', 'Virtual'].includes(url.searchParams.get('type') || ''), 422, 'invalid_type', 'Choose In person or Virtual.');
  need(await one(env, 'SELECT id FROM providers WHERE id = ?', url.searchParams.get('providerId') || ''), 404, 'provider_not_found', 'Provider not found.');
  return ok(await visitCopay(req, env, u.sub));
});

// Test support: arrange a patient visit in a state the public booking API
// rightly refuses (for example a visit already past its start time, needed to
// test the cancellation cutoff). Patient-scoped and duplicate-safe; never used
// by the patient UI.
route('POST', '/api/dev/appointments', async ({ req, env, user }) => {
  const u = requireRole(user, 'patient'); const b = await body<any>(req);
  need(b.providerId && b.start, 422, 'missing_fields', 'providerId and start are required.');
  const prov = await one<any>(env, 'SELECT * FROM providers WHERE id = ?', b.providerId);
  need(prov, 404, 'provider_not_found', 'Provider not found.');
  need(!(await one(env, "SELECT id FROM appointments WHERE provider_id = ? AND start = ? AND status != 'cancelled'", b.providerId, b.start)), 409, 'slot_taken', 'Someone just booked that slot. Pick another time.');
  const id = newId('AP');
  await run(env, 'INSERT INTO appointments (id, patient_id, provider_id, clinic_id, start, type, reason, status, created_at, copay_cents) VALUES (?,?,?,?,?,?,?,?,?,?)', id, u.pid, b.providerId, prov.clinic_id, b.start, b.type === 'Virtual' ? 'Virtual' : 'In person', b.reason ?? 'General visit', 'booked', nowIso(), (await visitCopay(req, env, u.sub)).copayCents);
  await audit(env, u.name, u.role, 'appointment.fixture', id, `${prov.name} @ ${b.start}`);
  return ok(await one(env, 'SELECT * FROM appointments WHERE id = ?', id), 201);
});

// ---------- appointments ----------
route('GET', '/api/appointments', async ({ req, env, url, user }) => {
  const u = requireRole(user); const s = url.searchParams;
  const base = 'SELECT a.*, p.name AS provider_name, p.title AS provider_title, p.specialty, c.name AS clinic_name, c.city, c.state, pt.first_name || \' \' || pt.last_name AS patient_name FROM appointments a JOIN providers p ON p.id = a.provider_id JOIN clinics c ON c.id = a.clinic_id JOIN patients pt ON pt.id = a.patient_id';
  if (u.role === 'patient') {
    const rows = await all<any>(env, `${base} WHERE a.patient_id = ? ORDER BY a.start DESC`, u.pid);
    // Section 10 opt-in real app bug (header x-parimipractice-bug: stale-read or ?bug=stale-read in the UI): about 1 read in 3
    // comes from a "lagging replica" that does not have the newest appointment yet. Off unless asked for.
    if (bugOn(req, 'stale-read') && rows.length && Math.random() < 0.34) { const newest = rows.reduce((a, b) => (String(b.created_at) > String(a.created_at) ? b : a)); return ok({ items: rows.filter((r) => r !== newest) }); }
    return ok({ items: rows });
  }
  const pid = s.get('patientId');
  if (pid) return ok({ items: await all(env, `${base} WHERE a.patient_id = ? ORDER BY a.start DESC`, pid) });
  return ok({ items: await all(env, `${base} ORDER BY a.created_at DESC LIMIT 100`) });
});
route('POST', '/api/appointments', async ({ req, env, user }) => {
  const u = requireRole(user, 'patient', 'frontdesk', 'admin'); const b = await body<any>(req);
  const patientId = u.role === 'patient' ? u.pid : b.patientId;
  need(patientId && b.providerId && b.start, 422, 'missing_fields', 'providerId and start are required.');
  // BR-BOOK-01: only a future, currently open slot can be booked.
  need(Date.parse(b.start + 'Z') > Date.now(), 422, 'in_past', 'Pick a time in the future.');
  const prov = await one<any>(env, 'SELECT * FROM providers WHERE id = ?', b.providerId);
  need(prov, 404, 'provider_not_found', 'Provider not found.');
  need(prov.accepting, 409, 'not_accepting', `${prov.name} is not accepting new patients.`);
  // The slot must be one the booking calendar shows as available: a weekday
  // half-hour on the provider grid, not pattern-closed, not already booked.
  const date = String(b.start).split('T')[0];
  const bookedStarts = new Set((await all<{ start: string }>(env, "SELECT start FROM appointments WHERE provider_id = ? AND start LIKE ? AND status != 'cancelled'", b.providerId, date + '%')).map((r) => r.start));
  const rh = strHash(b.providerId + date); const dow = new Date(date + 'T12:00:00Z').getUTCDay();
  let openSlot = false;
  if (dow !== 0 && dow !== 6) for (let i = 0; i < 18; i++) {
    const h = 8 + Math.floor(i / 2), m = i % 2 ? '30' : '00'; const start = `${date}T${String(h).padStart(2, '0')}:${m}:00`;
    if (start === b.start) { openSlot = !bookedStarts.has(start) && ((rh >> i) & 3) !== 0; break; }
  }
  need(openSlot, 409, 'slot_unavailable', 'That slot is not open for booking. Pick another time.');
  need(!(await one(env, "SELECT id FROM appointments WHERE provider_id = ? AND start = ? AND status != 'cancelled'", b.providerId, b.start)), 409, 'slot_taken', 'Someone just booked that slot. Pick another time.');
  const id = newId('AP');
  await run(env, 'INSERT INTO appointments (id, patient_id, provider_id, clinic_id, start, type, reason, status, created_at, copay_cents) VALUES (?,?,?,?,?,?,?,?,?,?)', id, patientId, b.providerId, prov.clinic_id, b.start, b.type === 'Virtual' ? 'Virtual' : 'In person', b.reason ?? 'General visit', 'booked', nowIso(), (await visitCopay(req, env, u.sub)).copayCents);
  await audit(env, u.name, u.role, 'appointment.book', id, `${prov.name} @ ${b.start}`);
  return ok(await one(env, 'SELECT * FROM appointments WHERE id = ?', id), 201);
});
route('PATCH', '/api/appointments/:id', async ({ req, env, user, params }) => {
  const u = requireRole(user); const b = await body<any>(req);
  const a = await one<any>(env, 'SELECT * FROM appointments WHERE id = ?', params.id);
  need(a, 404, 'not_found', 'Appointment not found.');
  if (u.role === 'patient') {
    need(a.patient_id === u.pid, 403, 'forbidden', 'Not your appointment.');
    need(b.status === 'cancelled' || b.start, 403, 'forbidden', 'Patients can only cancel or reschedule.');
  }
  if (b.start) {
    need(!(await one(env, "SELECT id FROM appointments WHERE provider_id = ? AND start = ? AND status != 'cancelled' AND id != ?", a.provider_id, b.start, a.id)), 409, 'slot_taken', 'That slot is taken.');
    await run(env, 'UPDATE appointments SET start = ? WHERE id = ?', b.start, a.id);
    await audit(env, u.name, u.role, 'appointment.reschedule', a.id, `${a.start} → ${b.start}`);
    if (b.notify && u.role !== 'patient') { // day planner: tell the patient about the new time
      const fmt = (s: string) => { const [d, t] = s.split('T'); const [h, mi] = t.split(':').map(Number); return `${new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })} at ${((h + 11) % 12) + 1}:${String(mi).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
      const t2 = nowIso();
      await run(env, 'INSERT INTO messages (id, patient_id, sender, sender_role, body, visible_at, created_at) VALUES (?,?,?,?,?,?,?)', newId('MSG'), a.patient_id, u.name, u.role,
        `Your appointment ${a.id} has moved from ${fmt(a.start)} to ${fmt(b.start)}. Reply here if the new time does not work for you.`, t2, t2);
      await audit(env, u.name, u.role, 'appointment.notify', a.id, 'patient notified of new time');
    }
  }
  if (b.status) {
    const allowed = ['booked', 'checked-in', 'in-room', 'done', 'cancelled', 'no-show'];
    need(allowed.includes(b.status), 422, 'bad_status', `status must be one of ${allowed.join(', ')}.`);
    if (u.role === 'frontdesk') need(['booked', 'checked-in', 'cancelled', 'no-show'].includes(b.status), 403, 'forbidden', 'Front desk can check in or cancel only.');
    // BR-BOOK-03 cancellation cutoff: a patient can cancel up to the visit start
    // time; at or after the start time, cancellation is refused.
    if (u.role === 'patient' && b.status === 'cancelled') {
      need(Date.parse(a.start + 'Z') > Date.now(), 409, 'cancel_cutoff', 'This visit has already started and can no longer be cancelled.');
    }
    await run(env, 'UPDATE appointments SET status = ? WHERE id = ?', b.status, a.id);
    await audit(env, u.name, u.role, `appointment.${b.status}`, a.id);
  }
  return ok(await one(env, 'SELECT * FROM appointments WHERE id = ?', a.id));
});
route('GET', '/api/schedule', async ({ env, url, user }) => {
  const u = requireRole(user, 'doctor', 'nurse', 'frontdesk', 'admin');
  const date = url.searchParams.get('date') ?? today(); const providerId = url.searchParams.get('providerId') ?? u.prov ?? 'PR001';
  const prov = await one<any>(env, 'SELECT * FROM providers WHERE id = ?', providerId);
  need(prov, 404, 'provider_not_found', 'Provider not found.');
  if (!(await one(env, 'SELECT 1 FROM schedule_days WHERE provider_id = ? AND date = ?', providerId, date))) {
    const pts = await all<{ id: string }>(env, 'SELECT id FROM patients WHERE id != ? LIMIT 400', 'PT00001');
    await insertMany(env, 'appointments', scheduleFor(providerId, prov.clinic_id, date, pts).map((a) => ({ ...a, joined_at: null, created_at: nowIso() })));
    await run(env, 'INSERT OR IGNORE INTO schedule_days (provider_id, date) VALUES (?,?)', providerId, date);
  }
  const items = await all(env, "SELECT a.*, pt.first_name || ' ' || pt.last_name AS patient_name, pt.mrn, pt.dob, pt.allergies FROM appointments a JOIN patients pt ON pt.id = a.patient_id WHERE a.provider_id = ? AND a.start LIKE ? AND a.status != 'cancelled' ORDER BY a.start", providerId, date + '%');
  return ok({ date, provider: prov, items });
});

// ---------- virtual visit waiting room ----------
route('POST', '/api/visits/:id/join', async ({ env, user, params }) => {
  const u = requireRole(user, 'patient');
  const a = await one<any>(env, 'SELECT * FROM appointments WHERE id = ? AND patient_id = ?', params.id, u.pid);
  need(a, 404, 'not_found', 'Visit not found.'); need(a.type === 'Virtual', 409, 'not_virtual', 'This is an in-person visit.');
  await run(env, 'UPDATE appointments SET joined_at = ?, status = ? WHERE id = ?', nowIso(), 'checked-in', a.id);
  await audit(env, u.name, u.role, 'visit.join', a.id);
  return ok({ joined: true });
});
route('GET', '/api/visits/:id/status', async ({ env, user, params }) => {
  const u = requireRole(user);
  const a = await one<any>(env, 'SELECT a.*, p.name AS provider_name FROM appointments a JOIN providers p ON p.id = a.provider_id WHERE a.id = ?', params.id);
  need(a && (u.role !== 'patient' || a.patient_id === u.pid), 404, 'not_found', 'Visit not found.');
  if (!a.joined_at) return ok({ phase: 'not-joined', message: 'Join the waiting room when you are ready.' });
  const s = (Date.now() - Date.parse(a.joined_at)) / 1000;
  const phases = [
    { until: 5, phase: 'checking-in', message: 'Checking your camera, microphone and connection…', position: 3 },
    { until: 11, phase: 'in-queue', message: 'You are in the queue.', position: 2 },
    { until: 17, phase: 'in-queue', message: 'You are next.', position: 1 },
    { until: 24, phase: 'provider-reviewing', message: `Dr. ${a.provider_name.split(' ').slice(-1)[0]} is reviewing your chart.`, position: 0 },
  ];
  const p: any = phases.find((x) => s < x.until) ?? { phase: 'ready', message: `${a.provider_name} is ready to see you.`, position: 0 };
  return ok({ ...p, elapsedSeconds: Math.round(s), provider: a.provider_name });
});

// ---------- messaging ----------
route('GET', '/api/messages', async ({ env, url, user }) => {
  const pid = await patientScope({ env, user, url } as Ctx, url.searchParams.get('patientId'));
  return ok({ items: await all(env, 'SELECT * FROM messages WHERE patient_id = ? AND visible_at <= ? ORDER BY visible_at', pid, nowIso()) });
});
route('POST', '/api/messages', async ({ req, env, user, url }) => {
  const u = requireRole(user); const b = await body<any>(req);
  const pid = await patientScope({ env, user, url } as Ctx, b.patientId);
  need(String(b.body ?? '').trim().length > 0, 422, 'empty', 'Message cannot be empty.');
  need(String(b.body).length <= 2000, 422, 'too_long', 'Message is limited to 2,000 characters.');
  const t = nowIso(); const id = newId('MSG');
  await run(env, 'INSERT INTO messages (id, patient_id, sender, sender_role, body, visible_at, created_at) VALUES (?,?,?,?,?,?,?)', id, pid, u.name, u.role, String(b.body).trim(), t, t);
  if (u.role === 'patient') {
    const replyAt = new Date(Date.now() + 4000 + Math.random() * 4000).toISOString();
    await run(env, 'INSERT INTO messages (id, patient_id, sender, sender_role, body, visible_at, created_at) VALUES (?,?,?,?,?,?,?)', newId('MSG'), pid, 'Grace Liu, RN', 'nurse',
      'Thanks for your message. A member of your care team will review it and reply within 1 business day. If this is an emergency, call 911.', replyAt, replyAt);
  }
  await audit(env, u.name, u.role, 'message.send', pid);
  return ok({ id, created_at: t }, 201);
});

// ---------- clinical data ----------
route('GET', '/api/labs', async ({ env, url, user }) => {
  const u = requireRole(user);
  need(u.role !== 'frontdesk', 403, 'forbidden', 'Front desk cannot view lab results.');
  const pid = await patientScope({ env, user, url } as Ctx, url.searchParams.get('patientId'));
  return ok({ patientId: pid, tests: Object.keys(LAB_TESTS).map((t) => ({ test: t, unit: LAB_TESTS[t].unit, low: LAB_TESTS[t].low, high: LAB_TESTS[t].high, results: labSeries(pid, t) })) });
});
route('GET', '/api/prescriptions', async ({ env, url, user }) => {
  const u = requireRole(user); need(u.role !== 'frontdesk', 403, 'forbidden', 'Front desk cannot view prescriptions.');
  const pid = await patientScope({ env, user, url } as Ctx, url.searchParams.get('patientId'));
  return ok({ items: await all(env, 'SELECT r.*, p.name AS prescriber FROM prescriptions r LEFT JOIN providers p ON p.id = r.provider_id WHERE r.patient_id = ? ORDER BY r.created_at DESC', pid) });
});
route('POST', '/api/prescriptions', async ({ req, env, user }) => {
  const u = requireRole(user, 'doctor'); const b = await body<any>(req);
  need(b.patientId && b.drug && b.sig, 422, 'missing_fields', 'Patient, drug and directions are required.');
  need(DRUGS.includes(b.drug), 422, 'unknown_drug', 'Pick a drug from the formulary list.');
  need(/^\d{4}$/.test(String(b.signaturePin ?? '')), 401, 'signature_required', 'Enter your 4-digit e-signature PIN.');
  const pt = await one<any>(env, 'SELECT allergies FROM patients WHERE id = ?', b.patientId);
  need(pt, 404, 'patient_not_found', 'Patient not found.');
  if (/amoxicillin/i.test(b.drug) && /penicillin/i.test(pt.allergies) && !b.overrideAllergy) throw new HttpError(409, 'allergy_conflict', 'Allergy alert: patient is allergic to Penicillin. Amoxicillin is a penicillin.', { overridable: true });
  const id = newId('RX');
  await run(env, 'INSERT INTO prescriptions (id, patient_id, provider_id, drug, sig, quantity, refills, status, pharmacy, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', id, b.patientId, u.prov, b.drug, b.sig, +b.quantity || 30, +b.refills || 0, 'Sent', b.pharmacy ?? 'ParimiPractice Pharmacy – San Jose', nowIso());
  await audit(env, u.name, u.role, 'rx.send', id, `${b.drug} for ${b.patientId}`);
  return ok(await one(env, 'SELECT * FROM prescriptions WHERE id = ?', id), 201);
});
route('POST', '/api/prescriptions/:id/refill', async ({ env, user, params }) => {
  const u = requireRole(user, 'patient');
  const rx = await one<any>(env, 'SELECT * FROM prescriptions WHERE id = ? AND patient_id = ?', params.id, u.pid);
  need(rx, 404, 'not_found', 'Prescription not found.');
  need(rx.status === 'Active', 409, 'not_active', 'Only active prescriptions can be refilled.');
  if (rx.refills <= 0) { await run(env, "UPDATE prescriptions SET status = 'Renewal requested' WHERE id = ?", rx.id); await audit(env, u.name, u.role, 'rx.renewal_request', rx.id); return ok({ status: 'Renewal requested', message: 'No refills left. Your provider has been asked to renew it.' }); }
  await run(env, "UPDATE prescriptions SET refills = refills - 1, status = 'Refill requested' WHERE id = ?", rx.id);
  await audit(env, u.name, u.role, 'rx.refill_request', rx.id);
  return ok({ status: 'Refill requested', message: 'Refill sent to your pharmacy. Ready in about 2 hours.' });
});
route('GET', '/api/insurance-cards', async ({ env, user }) => {
  const u = requireRole(user, 'patient');
  return ok({ items: await all(env, 'SELECT * FROM insurance_cards WHERE patient_id = ? ORDER BY created_at DESC', u.pid) });
});
route('POST', '/api/insurance-cards', async ({ req, env, user }) => {
  const u = requireRole(user, 'patient'); const b = await body<any>(req);
  need(['front', 'back'].includes(b.side), 422, 'bad_side', 'side must be front or back.');
  need(['image/png', 'image/jpeg', 'application/pdf'].includes(b.mime), 415, 'bad_type', 'Upload a PNG, JPG or PDF.');
  need(+b.size > 0 && +b.size <= 5 * 1024 * 1024, 413, 'too_large', 'Files must be 5 MB or smaller.');
  const id = newId('INS');
  await run(env, 'INSERT INTO insurance_cards (id, patient_id, side, filename, size, mime, created_at) VALUES (?,?,?,?,?,?,?)', id, u.pid, b.side, String(b.filename).slice(0, 120), +b.size, b.mime, nowIso());
  await audit(env, u.name, u.role, 'insurance.upload', id, b.side);
  return ok({ id, status: 'Received – verification pending' }, 201);
});
route('GET', '/api/bills', async ({ env, url, user }) => {
  const pid = await patientScope({ env, user, url } as Ctx, url.searchParams.get('patientId'));
  return ok({ items: await all(env, 'SELECT * FROM bills WHERE patient_id = ? ORDER BY service_date DESC', pid) });
});
route('POST', '/api/bills/:id/pay', async ({ req, env, user, params }) => {
  const u = requireRole(user, 'patient'); const b = await body<any>(req);
  const bill = await one<any>(env, 'SELECT * FROM bills WHERE id = ? AND patient_id = ?', params.id, u.pid);
  need(bill, 404, 'not_found', 'Bill not found.'); need(bill.status !== 'Paid', 409, 'already_paid', 'This bill is already paid.');
  need(String(b.paymentToken ?? '').startsWith('tok_'), 402, 'payment_required', 'Payment authorization missing.');
  const ref = newId('PAY');
  await run(env, "UPDATE bills SET status = 'Paid', paid_at = ?, payment_ref = ? WHERE id = ?", nowIso(), ref, bill.id);
  await audit(env, u.name, u.role, 'bill.pay', bill.id, `$${(bill.amount_cents / 100).toFixed(2)}`);
  return ok({ paid: true, receipt: ref });
});
route('GET', '/api/visit-summaries/:id', async ({ env, user, params }) => {
  const u = requireRole(user);
  const a = await one<any>(env, "SELECT a.*, p.name AS provider_name, p.title, p.specialty, c.name AS clinic_name, c.address, c.city, c.state, c.phone, pt.first_name || ' ' || pt.last_name AS patient_name, pt.mrn, pt.dob, pt.allergies, pt.meds FROM appointments a JOIN providers p ON p.id = a.provider_id JOIN clinics c ON c.id = a.clinic_id JOIN patients pt ON pt.id = a.patient_id WHERE a.id = ?", params.id);
  need(a && (u.role !== 'patient' || a.patient_id === u.pid), 404, 'not_found', 'Visit not found.');
  return ok({ ...a, vitals: vitalsFor(a.patient_id), diagnoses: ['Z00.00 – General adult exam (demo)', 'E03.9 – Hypothyroidism, unspecified (demo)'], plan: ['Continue current medications', 'Repeat labs in 3 months', 'Follow up in the portal with questions'] });
});

// ---------- provider workspace ----------
route('GET', '/api/patients', async ({ env, user }) => {
  requireRole(user, 'doctor', 'nurse', 'frontdesk', 'admin');
  const items = await all(env, 'SELECT p.id, p.mrn, p.first_name, p.last_name, p.dob, p.sex, p.city, p.state, p.insurer, p.risk, p.last_visit, pr.name AS pcp FROM patients p LEFT JOIN providers pr ON pr.id = p.pcp_id ORDER BY p.id');
  return ok({ total: items.length, items });
});
route('GET', '/api/patients/:id', async ({ env, user, params }) => {
  const u = requireRole(user, 'doctor', 'nurse', 'frontdesk', 'admin', 'patient');
  if (u.role === 'patient') need(params.id === u.pid, 403, 'forbidden', 'Not your record.');
  const p = await one<any>(env, 'SELECT p.*, pr.name AS pcp FROM patients p LEFT JOIN providers pr ON pr.id = p.pcp_id WHERE p.id = ?', params.id);
  need(p, 404, 'not_found', 'Patient not found.');
  await audit(env, u.name, u.role, 'chart.view', p.id);
  const clinical = u.role !== 'frontdesk';
  return ok({ ...p, allergies: clinical ? JSON.parse(p.allergies) : null, meds: clinical ? JSON.parse(p.meds) : null, vitals: clinical ? vitalsFor(p.id) : null, restricted: !clinical });
});
route('GET', '/api/patients/:id/notes', async ({ env, user, params }) => {
  requireRole(user, 'doctor', 'nurse', 'admin');
  return ok({ items: await all(env, 'SELECT * FROM notes WHERE patient_id = ? ORDER BY created_at DESC', params.id) });
});
route('POST', '/api/patients/:id/notes', async ({ req, env, user, params }) => {
  const u = requireRole(user, 'doctor', 'nurse'); const b = await body<any>(req);
  need(String(b.body ?? '').trim().length >= 10, 422, 'too_short', 'Notes need at least 10 characters.');
  const id = newId('NOTE');
  await run(env, 'INSERT INTO notes (id, patient_id, author, author_role, kind, body, created_at) VALUES (?,?,?,?,?,?,?)', id, params.id, u.name, u.role, b.kind ?? 'Progress note', String(b.body).trim(), nowIso());
  await audit(env, u.name, u.role, 'note.create', params.id);
  return ok(await one(env, 'SELECT * FROM notes WHERE id = ?', id), 201);
});
route('GET', '/api/lab-orders', async ({ env, url, user }) => {
  const u = requireRole(user, 'doctor', 'nurse', 'admin', 'patient'); // Section 7: patients read their own orders
  const pid = u.role === 'patient' ? (u.pid as string) : url.searchParams.get('patientId') ?? '';
  return ok({ items: await all(env, 'SELECT * FROM lab_orders WHERE patient_id = ? ORDER BY created_at DESC', pid) });
});
route('POST', '/api/lab-orders', async ({ req, env, user }) => {
  const u = requireRole(user, 'doctor'); const b = await body<any>(req);
  need(b.patientId && b.panel, 422, 'missing_fields', 'Patient and panel are required.');
  const id = newId('LO');
  await run(env, 'INSERT INTO lab_orders (id, patient_id, provider_id, panel, priority, status, created_at) VALUES (?,?,?,?,?,?,?)', id, b.patientId, u.prov, b.panel, b.priority ?? 'Routine', 'Ordered', nowIso());
  await audit(env, u.name, u.role, 'lab.order', id, b.panel);
  return ok(await one(env, 'SELECT * FROM lab_orders WHERE id = ?', id), 201);
});
route('GET', '/api/referrals', async ({ env, url, user }) => {
  requireRole(user, 'doctor', 'nurse', 'admin');
  return ok({ items: await all(env, 'SELECT r.*, c.name AS hospital FROM referrals r JOIN clinics c ON c.id = r.hospital_id WHERE r.patient_id = ? ORDER BY r.created_at DESC', url.searchParams.get('patientId') ?? '') });
});
route('POST', '/api/referrals', async ({ req, env, user }) => {
  const u = requireRole(user, 'doctor'); const b = await body<any>(req);
  need(b.patientId && b.hospitalId && b.specialty && b.reason, 422, 'missing_fields', 'Patient, hospital, specialty and reason are required.');
  const h = await one<any>(env, "SELECT * FROM clinics WHERE id = ? AND type = 'Network hospital' AND active = 1", b.hospitalId);
  need(h, 422, 'not_in_network', 'Pick an active network hospital.');
  const id = newId('REF');
  await run(env, 'INSERT INTO referrals (id, patient_id, provider_id, hospital_id, specialty, reason, urgency, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)', id, b.patientId, u.prov, b.hospitalId, b.specialty, b.reason, b.urgency ?? 'Routine', 'Sent', nowIso());
  await audit(env, u.name, u.role, 'referral.create', id, `${b.specialty} → ${h.name}`);
  return ok({ id, status: 'Sent', hospital: h.name }, 201);
});
route('GET', '/api/formulary', ({ user }) => { requireRole(user); return ok({ drugs: DRUGS, specialties: SPECIALTIES }); });

// ---------- admin / ops ----------
route('GET', '/api/admin/kpis', async ({ env, user }) => {
  requireRole(user, 'admin');
  const counts = await one<any>(env, "SELECT (SELECT COUNT(*) FROM patients) AS patients, (SELECT COUNT(*) FROM providers) AS providers, (SELECT COUNT(*) FROM clinics WHERE active = 1) AS locations, (SELECT COUNT(*) FROM appointments WHERE start LIKE ?) AS today", today() + '%');
  const r = Math.random;
  return ok({ ...counts, visitsToday: counts.today + Math.floor(r() * 400) + 900, waitMinutes: Math.round(6 + r() * 14), noShowRate: Math.round((4 + r() * 6) * 10) / 10, satisfaction: Math.round((4.4 + r() * 0.5) * 10) / 10, deltas: { visits: Math.round((r() * 20 - 6) * 10) / 10, wait: Math.round((r() * 20 - 10) * 10) / 10, noShow: Math.round((r() * 4 - 2) * 10) / 10 }, generatedAt: nowIso() });
});
route('GET', '/api/admin/visits-series', ({ url, user }) => {
  requireRole(user, 'admin'); const days = Math.min(90, Math.max(7, +(url.searchParams.get('days') ?? 14)));
  let inP = 900 + Math.random() * 200, virt = 300 + Math.random() * 100; const points: any[] = [];
  for (let d = days - 1; d >= 0; d--) { inP = Math.max(400, inP + (Math.random() - 0.48) * 120); virt = Math.max(100, virt + (Math.random() - 0.45) * 60); const dt = new Date(Date.now() - d * 86400000); points.push({ date: dt.toISOString().slice(0, 10), inPerson: Math.round(inP), virtual: Math.round(virt) }); }
  return ok({ days, points });
});
route('POST', '/api/admin/reset-demo', async ({ env, user }) => {
  const u = requireRole(user, 'admin');
  await seedDemoRecords(env, true);
  await audit(env, u.name, u.role, 'demo.reset', 'database', 'Demo patient records, demo users, flags and locations restored');
  return ok({ reset: true });
});
route('GET', '/api/users', async ({ env, user }) => { requireRole(user, 'admin'); return ok({ items: await all(env, 'SELECT u.id, u.email, u.name, u.role, u.locked, u.clinic_id, c.name AS clinic FROM users u LEFT JOIN clinics c ON c.id = u.clinic_id ORDER BY u.role, u.name') }); });
route('PATCH', '/api/users/:id', async ({ req, env, user, params }) => {
  const u = requireRole(user, 'admin'); const b = await body<any>(req);
  need(params.id !== u.sub, 409, 'self_change', 'You cannot change your own role or lock yourself out.');
  if (b.role) { need(['patient', 'doctor', 'nurse', 'frontdesk', 'admin'].includes(b.role), 422, 'bad_role', 'Unknown role.'); await run(env, 'UPDATE users SET role = ? WHERE id = ?', b.role, params.id); }
  if (b.locked !== undefined) await run(env, 'UPDATE users SET locked = ? WHERE id = ?', b.locked ? 1 : 0, params.id);
  await audit(env, u.name, u.role, b.role ? 'user.role_change' : b.locked ? 'user.lock' : 'user.unlock', params.id, b.role ?? '');
  return ok(await one(env, 'SELECT id, email, name, role, locked FROM users WHERE id = ?', params.id));
});
const SYNTH = [['Dr. Ava Kim', 'doctor', 'chart.view'], ['Luis Romero', 'frontdesk', 'appointment.checked-in'], ['Grace Liu, RN', 'nurse', 'vitals.record'], ['system', 'system', 'claims.batch_submitted'], ['Dr. Omar Shah', 'doctor', 'rx.send'], ['Hannah Park', 'patient', 'appointment.book'], ['system', 'system', 'backup.completed'], ['Kevin Ward', 'patient', 'bill.pay']];
route('GET', '/api/audit', async ({ env, url, user }) => {
  requireRole(user, 'admin', 'auditor'); // Section 7: the auditor reads the access log (and nothing clinical)
  const since = +(url.searchParams.get('since') ?? 0);
  if (url.searchParams.get('live') === '1' && Math.random() < 0.7) { // other users' activity across the network
    const [actor, role, action] = SYNTH[Math.floor(Math.random() * SYNTH.length)];
    await audit(env, actor, role, action, `PT${String(1 + Math.floor(Math.random() * 1200)).padStart(5, '0')}`, 'network activity');
  }
  return ok({ items: await all(env, 'SELECT * FROM audit WHERE id > ? ORDER BY id DESC LIMIT 60', since) });
});
route('GET', '/api/flags', async ({ req, env, user }) => {
  const u = requireRole(user);
  const flags = await all<any>(env, 'SELECT * FROM flags ORDER BY key');
  const evaluated: Record<string, string> = {};
  for (const f of flags) evaluated[f.key] = !f.enabled ? 'off' : f.variant === 'split' ? ((strHash(u.sub + f.key) % 100) < f.rollout ? 'B' : 'A') : f.variant;
  // booking_v2 is a client-pinned flag: cookie pp_flags=booking_v2:on|off|random or header x-parimipractice-flags (same syntax). Default off.
  const pin = ((req.headers.get('x-parimipractice-flags') ?? '') + ';' + decodeURIComponent((req.headers.get('cookie') ?? '').match(/(?:^|;\s*)pp_flags=([^;]*)/)?.[1] ?? '')).match(/booking_v2[:=](on|off|random)/);
  evaluated.booking_v2 = pin?.[1] === 'on' ? 'on' : 'off';
  return ok({ items: u.role === 'admin' ? flags : undefined, evaluated });
});
route('PATCH', '/api/flags/:key', async ({ req, env, user, params }) => {
  const u = requireRole(user, 'admin'); const b = await body<any>(req);
  need(await one(env, 'SELECT key FROM flags WHERE key = ?', params.key), 404, 'not_found', 'Flag not found.');
  await run(env, 'UPDATE flags SET enabled = COALESCE(?, enabled), variant = COALESCE(?, variant), rollout = COALESCE(?, rollout), updated_at = ? WHERE key = ?', b.enabled === undefined ? null : b.enabled ? 1 : 0, b.variant ?? null, b.rollout ?? null, nowIso(), params.key);
  await audit(env, u.name, u.role, 'flag.update', params.key, JSON.stringify(b));
  return ok(await one(env, 'SELECT * FROM flags WHERE key = ?', params.key));
});

// ---------- entry ----------
// ---------- Section 3 live features (see README "Live features") ----------
const VISIT_SQL = "SELECT a.*, p.name AS provider_name, p.title, p.specialty, pt.first_name || ' ' || pt.last_name AS patient_name FROM appointments a JOIN providers p ON p.id = a.provider_id JOIN patients pt ON pt.id = a.patient_id WHERE a.id = ?";
route('GET', '/api/assistant/stream', async ({ env, url, user }) => {
  const u = requireRole(user);
  const q = (url.searchParams.get('q') ?? '').slice(0, 300) || 'Summarize my visit';
  const visitId = url.searchParams.get('visit');
  let v: any = null;
  if (visitId) { v = await one<any>(env, VISIT_SQL, visitId); need(v && (u.role !== 'patient' || v.patient_id === u.pid), 404, 'not_found', 'Visit not found.'); }
  const ms = url.searchParams.get('ms');
  return assistantStream(v, q, { totalMs: ms !== null ? Math.min(20000, Math.max(0, +ms || 0)) : undefined, fail: url.searchParams.get('fail') === '1' });
});
route('POST', '/api/insurance/eligibility', async ({ env, url, user }) => {
  const u = requireRole(user, 'patient', 'frontdesk', 'admin', 'doctor', 'nurse');
  return eligibility(url, u.role === 'patient' ? { id: u.pid } : null);
});
route('GET', '/api/providers/:id', async ({ env, user, params }) => {
  requireRole(user);
  const p = await one<any>(env, 'SELECT p.*, c.name AS clinic_name, c.city, c.state FROM providers p LEFT JOIN clinics c ON c.id = p.clinic_id WHERE p.id = ?', params.id);
  need(p, 404, 'not_found', 'Provider not found.');
  return ok(p);
});
route('GET', '/api/vitals/history', async ({ env, url, user }) => {
  const pid = await patientScope({ env, user, url } as Ctx, url.searchParams.get('patientId'));
  const u = requireRole(user); need(u.role !== 'frontdesk', 403, 'forbidden', 'Front desk cannot see clinical data.');
  need(await one(env, 'SELECT id FROM patients WHERE id = ?', pid), 404, 'not_found', 'Patient not found.');
  return ok({ patientId: pid, unit: 'mmHg', items: bpHistory(pid, vitalsFor(pid).bp) });
});
route('POST', '/api/consents', async ({ req, env, user }) => {
  const u = requireRole(user, 'patient'); const b = await body<any>(req);
  const name = String(b.signature ?? '').trim();
  need(name.split(/\s+/).length >= 2, 422, 'signature_required', 'Type your first and last name to sign.');
  const id = 'PP-CON-' + newId('X').slice(2); const at = nowIso();
  await audit(env, u.name, u.role, 'consent.sign', id, `${String(b.form ?? 'telehealth')} signed as "${name.slice(0, 80)}"`);
  return ok({ id, form: String(b.form ?? 'telehealth'), signature: name, signedAt: at }, 201);
});
route('GET', '/api/clinics/nearest', async ({ env, url, user }) => {
  requireRole(user);
  const lat = Number(url.searchParams.get('lat')), lng = Number(url.searchParams.get('lng'));
  need(Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && url.searchParams.get('lat') !== null && url.searchParams.get('lng') !== null, 400, 'bad_location', 'lat and lng are required.');
  return ok({ lat, lng, items: nearest(await all(env, 'SELECT * FROM clinics'), lat, lng, Math.min(10, Number(url.searchParams.get('limit')) || 3)) });
});
route('GET', '/api/documents', async ({ env, user }) => {
  const u = requireRole(user, 'patient'); await docsTable(env);
  return ok({ items: await all(env, 'SELECT id, name, size, mime, sha256, created_at FROM documents WHERE patient_id = ? ORDER BY created_at DESC', u.pid) });
});
route('POST', '/api/documents', async ({ req, env, user }) => {
  const u = requireRole(user, 'patient'); await docsTable(env);
  const mime = (req.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const name = decodeURIComponent(req.headers.get('x-filename') || 'document').slice(0, 120);
  need(DOC_TYPES.includes(mime), 415, 'bad_type', `"${name}" is not a supported file type. Use PDF, JPG or PNG.`);
  const buf = await req.arrayBuffer();
  need(buf.byteLength > 0, 422, 'empty', 'The file is empty.');
  need(buf.byteLength <= DOC_MAX, 413, 'too_large', `"${name}" is larger than 5 MB.`);
  const id = 'PP-DOC-' + newId('X').slice(2); const created_at = nowIso(); const sha256 = await sha256Hex(buf);
  await run(env, 'INSERT INTO documents (id, patient_id, name, size, mime, sha256, created_at) VALUES (?,?,?,?,?,?,?)', id, u.pid, name, buf.byteLength, mime, sha256, created_at);
  await audit(env, u.name, u.role, 'document.upload', id, name);
  return ok({ id, name, size: buf.byteLength, mime, sha256, created_at }, 201);
});
route('DELETE', '/api/documents/:id', async ({ env, user, params }) => {
  const u = requireRole(user, 'patient'); await docsTable(env);
  need(await one(env, 'SELECT id FROM documents WHERE id = ? AND patient_id = ?', params.id, u.pid), 404, 'not_found', 'Document not found.');
  await run(env, 'DELETE FROM documents WHERE id = ?', params.id); await audit(env, u.name, u.role, 'document.delete', params.id);
  return ok({ deleted: params.id });
});
route('POST', '/api/intake', async ({ req, env, user }) => {
  const u = requireRole(user, 'patient'); const b = await body<any>(req);
  need(String(b.reason ?? '').trim().length > 0, 422, 'reason_required', 'Tell us the reason for your visit.');
  const id = 'PP-INT-' + newId('X').slice(2);
  await audit(env, u.name, u.role, 'intake.save', id, String(b.reason).slice(0, 120));
  return ok({ id, savedAt: nowIso() }, 201);
});
route('GET', '/api/admin/claims', async ({ url, user }) => { requireRole(user, 'admin'); return ok(claims(url.searchParams.get('status'))); });
route('GET', '/api/directory', async ({ url, user }) => { requireRole(user, 'admin', 'doctor', 'nurse', 'frontdesk'); return ok(directory(url)); });
route('GET', '/api/audit/history', async ({ url, user }) => { requireRole(user, 'admin'); return ok(auditHistory(url)); });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/ws/queue') {
      // Live waiting room over WebSocket: wss://<host>/ws/queue?token=<JWT>[&providerId=PR001][&demo=on]
      if ((req.headers.get('upgrade') ?? '').toLowerCase() !== 'websocket') return json(426, { error: 'upgrade_required', message: 'Connect with a WebSocket client.' }, { upgrade: 'websocket' });
      const tok = url.searchParams.get('token') || readCookie(req, SESSION_COOKIE) || ''; // Section 7: the opt-in session cookie also works
      const c = tok ? await verifyJwt(tok, env.JWT_SECRET || DEFAULT_SECRET).catch(() => null) : null;
      if (!c || !['doctor', 'nurse', 'frontdesk', 'admin'].includes(c.role)) return json(401, { error: 'unauthorized', message: 'A staff token is required (?token=).' });
      await ensureDb(env);
      return queueSocket(env, url.searchParams.get('providerId') ?? (c as any).prov ?? 'PR001', new Date().toISOString().slice(0, 10), url.searchParams.get('demo') === 'on');
    }
    if (!url.pathname.startsWith('/api/')) {
      // The SPA shell is served through the Worker so it carries security headers (assets are otherwise served directly).
      const shell = url.pathname === '/' || url.pathname === '/index.html';
      const res = await env.ASSETS.fetch(shell ? new Request(new URL('/app.html', url), req) : req);
      const h = new Headers(res.headers); h.set('x-frame-options', 'SAMEORIGIN'); h.set('referrer-policy', 'strict-origin-when-cross-origin'); h.set('x-content-type-options', 'nosniff');
      h.set('strict-transport-security', 'max-age=31536000; includeSubDomains'); h.set('permissions-policy', 'camera=(self), microphone=(self), geolocation=(self), clipboard-write=(self)'); // Section 5: device check, nearest clinic, copy member ID
      h.set('content-security-policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'");
      return new Response(res.body, { status: res.status, headers: h });
    }
    const started = Date.now(); const reqId = crypto.randomUUID().slice(0, 12);
    try {
      if (!env.DB) throw new HttpError(503, 'db_unavailable', 'Database is not bound.');
      await ensureDb(env); await ensureS7Accounts(env);
      const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
      if (!r) return json(req.method === 'OPTIONS' ? 204 : 404, req.method === 'OPTIONS' ? null : { error: 'not_found', message: `No route for ${req.method} ${url.pathname}` });
      const gated = await chaosGate(url.pathname, readChaos(req, url), r.minLatency);
      if (gated) return withMeta(gated, reqId, started);
      const m = url.pathname.match(r.re)!; const params: Record<string, string> = {}; r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      let user: Claims | null = null;
      const auth = req.headers.get('authorization');
      if (auth?.startsWith('Bearer ')) user = await verifyJwt(auth.slice(7), env.JWT_SECRET || DEFAULT_SECRET);
      else if (readCookie(req, SESSION_COOKIE)) user = await verifyJwt(readCookie(req, SESSION_COOKIE)!, env.JWT_SECRET || DEFAULT_SECRET).catch(() => null); // Section 7 opt-in cookie session (an expired cookie is simply no session)
      else if (url.pathname === '/api/assistant/stream' && url.searchParams.get('access_token')) user = await verifyJwt(url.searchParams.get('access_token')!, env.JWT_SECRET || DEFAULT_SECRET); // EventSource cannot send headers
      return withMeta(await r.h({ req, env, url, params, user }), reqId, started);
    } catch (e: any) {
      if (e instanceof HttpError && e.status === 403) {
        try { const a = req.headers.get('authorization'); const c = a?.startsWith('Bearer ') ? await verifyJwt(a.slice(7), env.JWT_SECRET || DEFAULT_SECRET) : null; if (c) await audit(env, c.name, c.role, 'access.denied', `${req.method} ${url.pathname}`, e.message); } catch { /* best effort */ }
      }
      if (e instanceof HttpError) return withMeta(json(e.status, { error: e.code, message: e.message, ...e.extra }), reqId, started);
      console.error(JSON.stringify({ reqId, path: url.pathname, error: String(e?.stack ?? e) }));
      return withMeta(json(500, { error: 'server_error', message: 'Something went wrong on our side.', requestId: reqId }), reqId, started);
    }
  },
};
function withMeta(res: Response, reqId: string, started: number) {
  const h = new Headers(res.headers); h.set('x-request-id', reqId); h.set('server-timing', `app;dur=${Date.now() - started}`);
  return new Response(res.body, { status: res.status, headers: h });
}
