// Section 10 checks: the opt-in stale-read bug (x-parimipractice-bug: stale-read) is intermittent, and off by default.
// Usage: BASE=… node tests/e2e/s10.mjs
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'https://parimipractice.sites.tab.bot'; const H = { 'x-parimipractice-latency': 'off' };
const res = []; const rec = (n, ok, d = '') => { res.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n} ${d ? '— ' + String(d).slice(0, 300) : ''}`); };
const b = await chromium.launch(); const rq = (await b.newContext()).request; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const l = await (await rq.post(`${BASE}/api/auth/login`, { headers: H, data: { email: 'patient@parimipractice.test', password: 'Patient@123' } })).json();
let code = ''; for (let i = 0; i < 12 && !code; i++) { await sleep(1000); const m = await (await rq.get(`${BASE}/api/dev/mailbox?email=patient@parimipractice.test`, { headers: H })).json(); const f = m.messages.find((x) => Date.parse(x.receivedAt) >= Date.parse(l.issuedAt)); if (f) code = f.code; }
const tok = (await (await rq.post(`${BASE}/api/auth/verify`, { headers: H, data: { challengeId: l.challengeId, code } })).json()).token; const A = { ...H, authorization: 'Bearer ' + tok };
const counts = async (extra) => { const out = []; for (let i = 0; i < 15; i++) out.push((await (await rq.get(`${BASE}/api/appointments`, { headers: { ...A, ...extra } })).json()).items.length); return out; };
const off = await counts({}); rec('Default: every read returns the same appointments', new Set(off).size === 1, off.join(','));
const on = await counts({ 'x-parimipractice-bug': 'stale-read' }); const short = on.filter((n) => n < Math.max(...on)).length;
rec('stale-read: some reads miss the newest appointment', short > 0 && short < on.length, `${on.join(',')} (${short}/15 stale)`);
const ctx = await b.newContext(); const page = await ctx.newPage();
await page.goto(`${BASE}/?latency=off&bug=stale-read#/login`); const on1 = await page.evaluate(() => localStorage.getItem('parimipractice.bug'));
await page.goto(`${BASE}/?bug=off#/login`); const off1 = await page.evaluate(() => localStorage.getItem('parimipractice.bug'));
rec('UI switch ?bug=stale-read is saved (the app client then sends the header); ?bug=off clears it', on1 === 'stale-read' && off1 === null, `saved=${on1}, after off=${off1}`);
await b.close(); console.log(`\n${res.filter(Boolean).length}/${res.length} passed`); process.exit(res.every(Boolean) ? 0 : 1);
