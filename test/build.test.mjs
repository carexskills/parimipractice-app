// Static checks on the built site + API source (run: npm run build && npm test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const site = new URL('../dist/site/', import.meta.url);
const read = (p) => readFileSync(new URL(p, site), 'utf8');

test('index.html has title, viewport, description and the app mount', () => {
  const html = read('app.html');
  assert.match(html, /<title>ParimiPractice[^<]+<\/title>/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(html, /<meta name="description"/);
  assert.match(html, /<div id="app"><\/div>/);
  assert.match(html, /src="\/assets\/app\.js"/);
});

test('every referenced local asset exists', () => {
  for (const f of ['assets/app.js', 'assets/frames.js', 'frames/checkout.html', 'frames/payment.html', 'frames/summary.html', 'frames/frames.css', 'favicon.svg', '_worker.js', 'tab-site.json']) assert.ok(existsSync(new URL(f, site)), f + ' missing');
});

test('fictional-use disclaimer is on the app and in every frame', () => {
  const disclaimer = 'ParimiPractice is a fictional training application. Not a real medical service.';
  assert.ok(read('assets/app.js').includes(disclaimer));
  for (const f of ['checkout', 'payment', 'summary']) assert.ok(read(`frames/${f}.html`).includes(disclaimer), f);
});

test('no placeholders or secrets left in the bundle', () => {
  const js = read('assets/app.js') + read('_worker.js');
  assert.doesNotMatch(js, /lorem ipsum|TODO|FIXME/i);
  assert.doesNotMatch(js, /sk_live_|AKIA[0-9A-Z]{16}/);
});

test('API declares the routes the challenge map relies on', () => {
  const w = read('_worker.js');
  for (const r of ['/api/auth/login', '/api/auth/verify', '/api/dev/mailbox', '/api/providers', '/api/appointments', '/api/patients', '/api/prescriptions', '/api/bills/:id/pay', '/api/audit', '/api/flags', '/api/admin/reset-demo']) assert.ok(w.includes(`"${r}"`), r);
});

test('worker binds a D1 database', () => {
  const cfg = JSON.parse(read('tab-site.json'));
  assert.deepEqual(cfg.bindings, [{ type: 'd1', name: 'DB' }]);
});
