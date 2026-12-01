import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';

// Exercise the real Worker and SQL through a small in-memory D1 adapter.
const bundle = await build({
  stdin: { contents: "export { default as worker } from './api/src/index'; export { SCHEMA, ensureDb, seedDemoRecords } from './api/src/db'; export { signJwt } from './api/src/auth';", resolveDir: process.cwd() },
  bundle: true, format: 'esm', platform: 'neutral', write: false,
});
const { worker, SCHEMA, ensureDb, signJwt } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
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
async function request(method, path, user, body) {
  const headers = { 'content-type': 'application/json', 'x-parimipractice-latency': 'off' };
  if (user) {
    tokens[user] ??= await signJwt({ sub: user, role: user === 'U-ADMIN' ? 'admin' : 'patient', name: user, email: user + '@test.test', pid: user === 'U-SILVER' ? 'PT-SILVER' : 'PT00001' }, env.JWT_SECRET);
    headers.authorization = 'Bearer ' + tokens[user];
  }
  const response = await worker.fetch(new Request('https://example.test/api' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env);
  const data = await response.json();
  return { status: response.status, data };
}

// BR-BOOK-03: a patient can cancel a booked visit up to its start time without a
// fee; at or after the start time, cancellation is refused, and the slot opens
// again after cancellation.
test('cancellation cutoff at the visit start time', async () => {
  sqlite.exec(SCHEMA);
  await ensureDb(env);

  // A visit that already started cannot be cancelled (arranged via the
  // test-support endpoint: the public booking API refuses past starts).
  const past = new Date(Date.now() - 2 * 3600000).toISOString().slice(0, 16) + ':00';
  const started = await request('POST', '/dev/appointments', 'U-PATIENT', { providerId: 'PR001', start: past, type: 'In person' });
  assert.equal(started.status, 201);
  const refused = await request('PATCH', '/appointments/' + started.data.id, 'U-PATIENT', { status: 'cancelled' });
  assert.equal(refused.status, 409);
  assert.equal(refused.data.error, 'cancel_cutoff');
  assert.equal(sqlite.prepare('SELECT status FROM appointments WHERE id = ?').get(started.data.id).status, 'booked');

  // A future visit can still be cancelled, and the slot opens again. The
  // booking API books only open calendar slots (BR-BOOK-01), so pick one.
  let day = new Date(Date.now() + 2 * 86400000);
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day = new Date(day.getTime() + 86400000);
  const date = day.toISOString().slice(0, 10);
  const slots = await request('GET', `/providers/PR001/slots?date=${date}`, 'U-PATIENT');
  const future = slots.data.slots.find((slot) => slot.available).start;
  const upcoming = await request('POST', '/appointments', 'U-PATIENT', { providerId: 'PR001', start: future, type: 'In person' });
  assert.equal(upcoming.status, 201);
  const cancelled = await request('PATCH', '/appointments/' + upcoming.data.id, 'U-PATIENT', { status: 'cancelled' });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.status, 'cancelled');
  const rebooked = await request('POST', '/appointments', 'U-PATIENT', { providerId: 'PR001', start: future, type: 'Virtual' });
  assert.equal(rebooked.status, 201);

  // Rescheduling is unaffected by the cutoff guard.
  const later = new Date(Date.now() + 50 * 3600000).toISOString().slice(0, 16) + ':00';
  const moved = await request('PATCH', '/appointments/' + rebooked.data.id, 'U-PATIENT', { start: later });
  assert.equal(moved.status, 200);
  assert.equal(moved.data.start, later);
});
