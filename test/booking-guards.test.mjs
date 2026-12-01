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
function futureWeekday(daysAhead) {
  let d = new Date(Date.now() + daysAhead * 86400000);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() + 86400000);
  return d.toISOString().slice(0, 10);
}

// BR-BOOK-01: a patient can book only a future, currently open slot. Booking a
// past slot or a slot the calendar shows as unavailable is refused, and the
// test-support endpoint remains able to arrange a past visit for cutoff tests.
test('booking guards refuse past and closed slots', async () => {
  sqlite.exec(SCHEMA);
  await ensureDb(env);

  // A past start is refused by the public booking API.
  const past = new Date(Date.now() - 2 * 3600000).toISOString().slice(0, 16) + ':00';
  const pastBooking = await request('POST', '/appointments', 'U-PATIENT', { providerId: 'PR001', start: past, type: 'In person' });
  assert.equal(pastBooking.status, 422);
  assert.equal(pastBooking.data.error, 'in_past');

  // A slot the calendar shows as unavailable is refused; an open one books.
  const date = futureWeekday(5);
  const slots = await request('GET', `/providers/PR001/slots?date=${date}`, 'U-PATIENT');
  assert.equal(slots.status, 200);
  const closed = slots.data.slots.find((s) => !s.available);
  const open = slots.data.slots.find((s) => s.available);
  assert.ok(closed && open, 'fixture date needs both a closed and an open slot');
  const closedBooking = await request('POST', '/appointments', 'U-PATIENT', { providerId: 'PR001', start: closed.start, type: 'In person' });
  assert.equal(closedBooking.status, 409);
  assert.equal(closedBooking.data.error, 'slot_unavailable');
  const openBooking = await request('POST', '/appointments', 'U-PATIENT', { providerId: 'PR001', start: open.start, type: 'In person' });
  assert.equal(openBooking.status, 201);
  assert.equal(openBooking.data.status, 'booked');
  const rebooked = await request('POST', '/appointments', 'U-PATIENT', { providerId: 'PR001', start: open.start, type: 'Virtual' });
  assert.equal(rebooked.status, 409);
  assert.equal(rebooked.data.error, 'slot_taken');

  // The test-support endpoint still arranges a past booked visit (and stays
  // duplicate-safe) so cancellation-cutoff tests keep their fixture.
  const arranged = await request('POST', '/dev/appointments', 'U-PATIENT', { providerId: 'PR001', start: past, type: 'In person' });
  assert.equal(arranged.status, 201);
  assert.equal(arranged.data.status, 'booked');
  const duplicate = await request('POST', '/dev/appointments', 'U-PATIENT', { providerId: 'PR001', start: past, type: 'In person' });
  assert.equal(duplicate.status, 409);
});
