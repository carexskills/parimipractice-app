// Section 7 checks (auth, roles and state). Usage: BASE=https://parimipractice.sites.tab.bot node tests/e2e/s7.mjs
import { chromium } from 'playwright-core';
import crypto from 'node:crypto';
const BASE = process.env.BASE || 'https://parimipractice.sites.tab.bot';
const H = { 'x-parimipractice-latency': 'off', 'x-parimipractice-chaos': 'off' };
const res = []; const rec = (n, ok, d = '') => { res.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n} ${d ? '— ' + String(d).slice(0, 220) : ''}`); };
const check = async (n, fn) => { try { rec(n, true, await fn()); } catch (e) { rec(n, false, e.message.split('\n')[0]); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function totp(secret, t = Date.now()) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '', out = [];
  for (const c of secret) bits += A.indexOf(c).toString(2).padStart(5, '0');
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(t / 30000)));
  const h = crypto.createHmac('sha1', Buffer.from(out)).update(msg).digest(); const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const browser = await chromium.launch({ headless: true });
const rq = (await browser.newContext()).request;
async function apiLogin(email, password) {
  const l = await (await rq.post(`${BASE}/api/auth/login`, { headers: H, data: { email, password } })).json();
  let code = ''; for (let i = 0; i < 12 && !code; i++) { await sleep(1000); const m = await (await rq.get(`${BASE}/api/dev/mailbox?email=${email}`, { headers: H })).json(); const f = m.messages.find((x) => Date.parse(x.receivedAt) >= Date.parse(l.issuedAt)); if (f) code = f.code; }
  const v = await (await rq.post(`${BASE}/api/auth/verify`, { headers: H, data: { challengeId: l.challengeId, code } })).json(); return v.token;
}
async function uiLogin(page, email, pw, q = '?latency=off') {
  await page.goto(`${BASE}/${q}#/login`); await page.getByLabel('Email address').fill(email); await page.getByLabel('Password', { exact: true }).fill(pw);
  await page.getByTestId('login-submit').click(); await page.getByRole('heading', { name: 'Verify it’s you' }).waitFor();
  const code = (await page.getByTestId('otp-code').textContent({ timeout: 20000 })).trim(); const boxes = page.getByRole('group', { name: '6-digit code' }).locator('input');
  for (let i = 0; i < 6; i++) await boxes.nth(i).fill(code[i]);
  await page.waitForURL(/#\/(patient|provider|admin|audit)\//, { timeout: 20000 });
}
const SECRET = 'PARIMIPRACTICETOTPDEMO22';
await check('TOTP: login says channel totp, no email code', async () => {
  const l = await (await rq.post(`${BASE}/api/auth/login`, { headers: H, data: { email: 'doctor.totp@parimipractice.test', password: 'Doctor@123' } })).json();
  if (l.channel !== 'totp') throw new Error(JSON.stringify(l));
  const v = await rq.post(`${BASE}/api/auth/verify`, { headers: H, data: { challengeId: l.challengeId, code: totp(SECRET) } }); const j = await v.json();
  if (!v.ok() || j.user.role !== 'doctor') throw new Error(v.status() + JSON.stringify(j)); return `verified as ${j.user.name}`;
});
await check('TOTP: 5 wrong codes lock the sign-in (429)', async () => {
  const l = await (await rq.post(`${BASE}/api/auth/login`, { headers: H, data: { email: 'doctor.totp@parimipractice.test', password: 'Doctor@123' } })).json(); const st = [];
  for (let i = 0; i < 6; i++) { const r = await rq.post(`${BASE}/api/auth/verify`, { headers: H, data: { challengeId: l.challengeId, code: '000000' } }); st.push(r.status() + ':' + (await r.json()).error); }
  if (!st[5].startsWith('429')) throw new Error(st.join(' ')); return st.join(' ');
});
await check('TOTP: UI sign-in with an authenticator code', async () => {
  const ctx = await browser.newContext(); const p = await ctx.newPage();
  await p.goto(`${BASE}/?latency=off#/login`); await p.getByLabel('Email address').fill('doctor.totp@parimipractice.test'); await p.getByLabel('Password', { exact: true }).fill('Doctor@123');
  await p.getByTestId('login-submit').click(); await p.getByTestId('totp-hint').waitFor();
  const code = totp(SECRET); const boxes = p.getByRole('group', { name: '6-digit code' }).locator('input'); for (let i = 0; i < 6; i++) await boxes.nth(i).fill(code[i]);
  await p.getByRole('region', { name: 'Booked' }).waitFor({ timeout: 20000 }); const inboxHidden = await p.getByRole('complementary', { name: /inbox/i }).count(); await ctx.close(); return 'schedule shown; visible inbox panels=' + inboxHidden;
});
await check('Auditor: reads access log, clinical notes 403 (API)', async () => {
  const t = await apiLogin('auditor@parimipractice.test', 'Auditor@123'); const A = { ...H, authorization: 'Bearer ' + t };
  const a = await rq.get(`${BASE}/api/audit`, { headers: A }); const n = await rq.get(`${BASE}/api/patients/PT00001/notes`, { headers: A });
  if (a.status() !== 200 || n.status() !== 403) throw new Error(`audit ${a.status()} notes ${n.status()}`); return `audit 200 (${(await a.json()).items.length} rows), notes 403 ${(await n.json()).message}`;
});
await check('Auditor: UI lands on Access log; chart is Access denied', async () => {
  const ctx = await browser.newContext(); const p = await ctx.newPage(); await uiLogin(p, 'auditor@parimipractice.test', 'Auditor@123');
  await p.getByRole('table', { name: 'Access log' }).waitFor({ timeout: 20000 }); const rows = await p.getByTestId('access-row').count();
  await p.goto(`${BASE}/?latency=off#/provider/chart/PT00001`); await p.getByRole('heading', { name: '403 · Access denied' }).waitFor(); await ctx.close(); return `${rows} rows; chart denied`;
});
await check('Two roles: doctor orders a lab, patient sees it (API + UI)', async () => {
  const dt = await apiLogin('doctor@parimipractice.test', 'Doctor@123');
  const o = await (await rq.post(`${BASE}/api/lab-orders`, { headers: { ...H, authorization: 'Bearer ' + dt }, data: { patientId: 'PT00001', panel: 'Hemoglobin A1C', priority: 'Routine' } })).json();
  const ctx = await browser.newContext(); const p = await ctx.newPage(); await uiLogin(p, 'patient@parimipractice.test', 'Patient@123');
  await p.goto(`${BASE}/?latency=off#/patient/lab-orders`); await p.locator(`[data-order-id="${o.id}"]`).waitFor({ timeout: 20000 }); const st = await p.getByRole('status', { name: 'Lab orders status' }).textContent(); await ctx.close(); return `${o.id} visible; ${st}`;
});
await check('Cookie session: HttpOnly pp_session, no token in localStorage, expiry → Session expired prompt', async () => {
  const ctx = await browser.newContext(); const p = await ctx.newPage(); await uiLogin(p, 'patient@parimipractice.test', 'Patient@123', '?latency=off&session=cookie');
  const ck = (await ctx.cookies()).find((c) => c.name === 'pp_session'); const tok = await p.evaluate(() => localStorage.getItem('parimipractice.token'));
  if (!ck || !ck.httpOnly || tok) throw new Error(`cookie=${!!ck} httpOnly=${ck?.httpOnly} token=${!!tok}`);
  await ctx.clearCookies({ name: 'pp_session' }); await p.goto(`${BASE}/?latency=off#/patient/messages`);
  const dlg = p.getByRole('alertdialog', { name: 'Session expired' }); await dlg.waitFor({ timeout: 15000 }); await dlg.getByRole('button', { name: 'Sign in again' }).click(); await p.waitForURL(/#\/login/);
  await p.goto(`${BASE}/?session=local#/login`); await ctx.close(); return 'cookie httpOnly, prompt shown, back to login';
});
await check('IndexedDB session: storageState({ indexedDB: true }) restores the sign-in', async () => {
  const ctx = await browser.newContext(); const p = await ctx.newPage(); await uiLogin(p, 'patient@parimipractice.test', 'Patient@123', '?latency=off&session=indexeddb');
  const tok = await p.evaluate(() => localStorage.getItem('parimipractice.token')); if (tok) throw new Error('token in localStorage');
  const state = await ctx.storageState({ indexedDB: true }); await ctx.close();
  const idb = JSON.stringify(state.origins.map((o) => o.indexedDB || [])); if (!idb.includes('token')) throw new Error('no token in indexedDB state');
  const c2 = await browser.newContext({ storageState: state }); const p2 = await c2.newPage(); await p2.goto(`${BASE}/?latency=off#/patient/home`);
  await p2.getByRole('link', { name: 'Book a visit' }).waitFor({ timeout: 20000 }); await c2.close(); return 'restored from IndexedDB';
});
await check('Test data: create clinic, search ?q=, DELETE; demo clinic DELETE → 409', async () => {
  const t = await apiLogin('admin@parimipractice.test', 'Admin@123'); const A = { ...H, authorization: 'Bearer ' + t }; const name = 'W7 Isolation Clinic ' + Date.now();
  const c = await (await rq.post(`${BASE}/api/clinics`, { headers: A, data: { name, type: 'Primary care clinic', city: 'Austin', state: 'TX' } })).json();
  const s = await (await rq.get(`${BASE}/api/clinics?q=${encodeURIComponent(name)}`, { headers: A })).json();
  const d = await rq.delete(`${BASE}/api/clinics/${c.id}`, { headers: A }); const d2 = await rq.delete(`${BASE}/api/clinics/CL001`, { headers: A });
  if (s.items.length !== 1 || d.status() !== 200 || d2.status() !== 409) throw new Error(`search ${s.items.length} del ${d.status()} demo ${d2.status()}`); return `${c.id} found, deleted; CL001 409`;
});
await browser.close();
console.log(`\n${res.filter(Boolean).length}/${res.length} passed`);
process.exit(res.every(Boolean) ? 0 : 1);
