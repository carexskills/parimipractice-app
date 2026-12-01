import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';

// Exercise the real Worker and SQL through a small in-memory D1 adapter.
const bundle = await build({
  stdin: { contents: "export { default as worker } from './api/src/index'; export { SCHEMA, ensureDb, seedDemoRecords } from './api/src/db'; export { signJwt } from './api/src/auth';", resolveDir: process.cwd() },
  bundle: true, format: 'esm', platform: 'neutral', write: false,
});
const { worker, SCHEMA, ensureDb, seedDemoRecords, signJwt } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const sqlite = new DatabaseSync(':memory:');
function prepare(sql) {
  let args = [];
  const statement = {
    bind(...values) { args = values; return statement; },
    async all() { return { results: sqlite.prepare(sql).all(...args) }; },
    async first() { return sqlite.prepare(sql).get(...args) ?? null; },
    async run() { sqlite.prepare(sql).run(...args); return { success: true }; },
  };
  return statement;
}
const env = { DB: { prepare, batch: (stmts) => Promise.all(stmts.map((s) => s.run())) }, JWT_SECRET: 'test-secret' };
const tokens = {};
async function request(method, path, user, body, bug) {
  const headers = { 'content-type': 'application/json', 'x-parimipractice-latency': 'off' };
  if (user) {
    tokens[user] ??= await signJwt({ sub: user, role: user === 'U-ADMIN' ? 'admin' : 'patient', name: user, email: user + '@test.test', pid: user === 'U-SILVER' ? 'PT-SILVER' : 'PT00001' }, env.JWT_SECRET);
    headers.authorization = 'Bearer ' + tokens[user];
  }
  if (bug) headers['x-parimipractice-bug'] = bug;
  const response = await worker.fetch(new Request('https://example.test/api' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env);
  const data = await response.json();
  return { status: response.status, data };
}

test('copay, account faults, MFA resend, migration and resets', async () => {
  // A pre-feature schema must migrate without losing existing data.
  sqlite.exec(SCHEMA);
  sqlite.exec("INSERT INTO meta VALUES ('legacy-marker', 'preserved')");
  await ensureDb(env);
  assert.equal(sqlite.prepare("SELECT v FROM meta WHERE k='legacy-marker'").get().v, 'preserved');
  assert.ok(sqlite.prepare('PRAGMA table_info(appointments)').all().some((c) => c.name === 'copay_cents'));
  assert.equal(sqlite.prepare("SELECT plan FROM patients WHERE id='PT-SILVER'").get().plan, 'Silver');
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM appointments WHERE patient_id='PT-SILVER'").get().n, 0);
  assert.equal((await request('GET', '/me/faults')).status, 401);
  assert.equal((await request('GET', '/copay?providerId=PR001&type=Virtual')).status, 401);
  assert.deepEqual((await request('GET', '/me/faults', 'U-SILVER')).data, { faults: [] });
  const quote = '/copay?providerId=PR001&type=In%20person';
  assert.deepEqual((await request('GET', quote, 'U-SILVER')).data, { plan: 'Silver', visitType: 'Standard visit', copayCents: 1500, copay: '$15.00' });
  assert.equal((await request('PUT', '/me/faults', 'U-SILVER', { fault: 'copay', on: 'true' })).status, 422);
  await request('PUT', '/me/faults', 'U-SILVER', { fault: 'copay', on: true });
  assert.equal((await request('GET', quote, 'U-SILVER')).data.copayCents, 2500);
  assert.equal((await request('GET', quote, 'U-PATIENT')).data.copayCents, 1500);
  assert.equal((await request('GET', quote, 'U-PATIENT', undefined, 'copay')).data.copayCents, 2500);
  // The booking API books only open calendar slots (BR-BOOK-01), so pick two.
  let d = new Date(Date.now() + 7 * 86400000);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() + 86400000);
  const day = d.toISOString().slice(0, 10);
  const openSlots = (await request('GET', `/providers/PR001/slots?date=${day}`, 'U-SILVER')).data.slots.filter((slot) => slot.available);
  const booked = await request('POST', '/appointments', 'U-SILVER', { providerId: 'PR001', start: openSlots[0].start, type: 'Virtual' });
  assert.equal(booked.status, 201);
  assert.equal(booked.data.copay_cents, 2500);
  await request('PUT', '/me/faults', 'U-SILVER', { fault: 'copay', on: false });
  const appointments = (await request('GET', '/appointments', 'U-SILVER')).data.items;
  assert.equal(appointments.find((a) => a.id === booked.data.id).copay_cents, 2500);
  const normal = await request('POST', '/appointments', 'U-SILVER', { providerId: 'PR001', start: openSlots[1].start, type: 'In person' });
  assert.equal(normal.data.copay_cents, 1500);
  const login = await request('POST', '/auth/login', undefined, { email: 'silver@parimipractice.test', password: 'Silver@123' });
  assert.equal(login.status, 200);
  const challengeId = login.data.challengeId;
  const countMail = () => sqlite.prepare("SELECT COUNT(*) AS n FROM mailbox WHERE to_email='silver@parimipractice.test'").get().n;
  let count = countMail();
  await request('PUT', '/me/faults', 'U-SILVER', { fault: 'mfa-resend', on: true });
  assert.equal((await request('POST', '/auth/resend', undefined, { challengeId })).status, 200);
  assert.equal(countMail(), count);
  await request('PUT', '/me/faults', 'U-SILVER', { fault: 'mfa-resend', on: false });
  await request('POST', '/auth/resend', undefined, { challengeId });
  assert.equal(countMail(), ++count);
  await request('POST', '/auth/resend', undefined, { challengeId }, 'mfa-resend');
  assert.equal(countMail(), count);
  const code = sqlite.prepare('SELECT code FROM otp_challenges WHERE id=?').get(challengeId).code;
  const verified = await request('POST', '/auth/verify', undefined, { challengeId, code });
  assert.equal(verified.status, 200);
  assert.equal(verified.data.user.name, 'Sam Rivera');
  assert.equal(verified.data.user.patientId, 'PT-SILVER');
  assert.equal(verified.data.user.role, 'patient');
  await request('PUT', '/me/faults', 'U-SILVER', { fault: 'copay', on: true });
  assert.equal((await request('POST', '/admin/reset-demo', 'U-ADMIN')).status, 200);
  assert.deepEqual((await request('GET', '/me/faults', 'U-SILVER')).data.faults, []);
  await request('PUT', '/me/faults', 'U-SILVER', { fault: 'mfa-resend', on: true });
  await seedDemoRecords(env, true); // Same reset routine used by the daily reset.
  assert.deepEqual((await request('GET', '/me/faults', 'U-SILVER')).data.faults, []);
  const spec = (await request('GET', '/openapi.json')).data;
  assert.ok(spec.paths['/api/copay'].get);
  assert.ok(spec.paths['/api/me/faults'].put.requestBody);
});
