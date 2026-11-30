// Section 8 checks: clean console on every main page per role (for an auto "fail on console error" fixture), and the OpenAPI document.
// Usage: BASE=https://parimipractice.sites.tab.bot node tests/e2e/s8.mjs
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'https://parimipractice.sites.tab.bot';
const res = []; const rec = (n, ok, d = '') => { res.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n} ${d ? '— ' + String(d).slice(0, 400) : ''}`); };
const PAGES = {
  'patient@parimipractice.test|Patient@123': ['patient/home', 'patient/find', 'patient/appointments', 'patient/messages', 'patient/labs', 'patient/lab-orders', 'patient/meds', 'patient/insurance', 'patient/billing', 'patient/documents', 'patient/intake', 'patient/vitals', 'settings'],
  'doctor@parimipractice.test|Doctor@123': ['provider/schedule', 'provider/patients', 'provider/chart/PT00001', 'provider/planner', 'settings'],
  'admin@parimipractice.test|Admin@123': ['admin/overview', 'admin/audit', 'admin/locations', 'admin/users', 'admin/flags', 'admin/claims', 'audit/access-log'],
  'auditor@parimipractice.test|Auditor@123': ['audit/access-log'],
};
const browser = await chromium.launch({ headless: true });
for (const [cred, pages] of Object.entries(PAGES)) {
  const [email, pw] = cred.split('|'); const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage(); let cur = 'login';
  const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(`${cur}: ${m.text()}`); }); page.on('pageerror', (e) => errs.push(`${cur}: pageerror ${e.message}`));
  await page.goto(`${BASE}/?latency=off#/login`); await page.getByLabel('Email address').fill(email); await page.getByLabel('Password', { exact: true }).fill(pw);
  await page.getByTestId('login-submit').click(); const code = (await page.getByTestId('otp-code').textContent({ timeout: 20000 })).trim();
  const boxes = page.getByRole('group', { name: '6-digit code' }).locator('input'); for (let i = 0; i < 6; i++) await boxes.nth(i).fill(code[i]);
  await page.waitForURL(/#\/(patient|provider|admin|audit)\//, { timeout: 20000 });
  for (const p of pages) { cur = p; await page.goto(`${BASE}/?latency=off#/${p}`); await page.waitForLoadState('networkidle').catch(() => undefined); await page.waitForTimeout(1200); }
  rec(`Clean console: ${email.split('@')[0]} (${pages.length} pages)`, errs.length === 0, errs.join(' | ') || 'no console errors');
  await ctx.close();
}
const ctx = await browser.newContext(); const r = await ctx.request.get(`${BASE}/api/openapi.json`); const doc = await r.json();
const ops = Object.values(doc.paths || {}).reduce((n, p) => n + Object.keys(p).length, 0);
rec('OpenAPI document', r.ok() && doc.openapi === '3.1.0' && ops > 50 && !!doc.paths['/api/clinics/{id}']?.delete, `${doc.openapi}, ${Object.keys(doc.paths || {}).length} paths, ${ops} operations`);
await browser.close(); console.log(`\n${res.filter(Boolean).length}/${res.length} passed`); process.exit(res.every(Boolean) ? 0 : 1);
