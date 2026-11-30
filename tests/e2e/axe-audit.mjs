import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = process.env.BASE; const AXE = fs.readFileSync('/tmp/axe/node_modules/axe-core/axe.min.js', 'utf8'); const Q = process.env.Q || '?latency=off';
const PAGES = { '': ['login'], 'patient@parimipractice.test|Patient@123': ['patient/home', 'patient/find', 'patient/appointments', 'patient/messages', 'patient/labs', 'patient/insurance', 'patient/billing', 'settings'],
  'doctor@parimipractice.test|Doctor@123': ['provider/schedule', 'provider/patients', 'provider/chart/PT00001'], 'admin@parimipractice.test|Admin@123': ['admin/overview', 'admin/audit', 'admin/locations'] };
const b = await chromium.launch(); const out = {};
for (const [cred, pages] of Object.entries(PAGES)) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, bypassCSP: true }); const page = await ctx.newPage();
  if (cred) { const [email, pw] = cred.split('|'); await page.goto(`${BASE}/${Q}#/login`); await page.getByLabel('Email address').fill(email); await page.getByLabel('Password', { exact: true }).fill(pw);
    await page.getByTestId('login-submit').click(); const code = (await page.getByTestId('otp-code').textContent({ timeout: 20000 })).trim(); const boxes = page.getByRole('group', { name: '6-digit code' }).locator('input'); for (let i = 0; i < 6; i++) await boxes.nth(i).fill(code[i]); await page.waitForURL(/#\/(patient|provider|admin)\//, { timeout: 20000 }); }
  for (const p of pages) { await page.goto(`${BASE}/${Q}#/${p}`); await page.waitForLoadState('networkidle').catch(() => 0); await page.waitForTimeout(1500); await page.addScriptTag({ content: AXE });
    const r = await page.evaluate(async () => { const res = await (window).axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }); return res.violations.map((v) => `${v.id}(${v.impact})x${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' , ')}`); });
    out[p] = r; console.log(p, JSON.stringify(r)); }
  await ctx.close(); }
await b.close();
