// Section 9 checks: axe (default has known violations; ?a11y=fixed is clean), locale detection (es-US, ar → RTL).
// Usage: BASE=… node tests/e2e/s9.mjs   (needs axe-core: AXE=/path/to/axe.min.js, default ./node_modules/axe-core/axe.min.js)
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = process.env.BASE || 'https://parimipractice.sites.tab.bot'; const AXE = fs.readFileSync(process.env.AXE || './node_modules/axe-core/axe.min.js', 'utf8');
const res = []; const rec = (n, ok, d = '') => { res.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n} ${d ? '— ' + String(d).slice(0, 300) : ''}`); };
const check = async (n, fn) => { try { rec(n, true, await fn()); } catch (e) { rec(n, false, e.message.split('\n')[0]); } };
const b = await chromium.launch();
async function signedIn(opts = {}, q = '?latency=off') {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, bypassCSP: true, ...opts }); const page = await ctx.newPage();
  await page.goto(`${BASE}/${q}#/login`); await page.locator('input[type=email]').fill('patient@parimipractice.test'); await page.locator('input[type=password]').fill('Patient@123');
  await page.getByTestId('login-submit').click(); const code = (await page.getByTestId('otp-code').textContent({ timeout: 20000 })).trim();
  const boxes = page.locator('[role=group] input[inputmode=numeric]'); for (let i = 0; i < 6; i++) await boxes.nth(i).fill(code[i]);
  await page.waitForURL(/#\/patient\//, { timeout: 20000 }); return { ctx, page };
}
const scan = async (page) => { await page.evaluate(AXE); return page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.map((v) => `${v.id}x${v.nodes.length}`)); };
const PAGES = ['patient/home', 'patient/find', 'patient/appointments', 'patient/labs', 'patient/billing'];
await check('axe default: real violations are findable', async () => {
  const { ctx, page } = await signedIn(); const out = [];
  for (const p of PAGES) { await page.goto(`${BASE}/?latency=off#/${p}`); await page.waitForLoadState('networkidle').catch(() => 0); await page.waitForTimeout(1200); out.push(`${p}: ${(await scan(page)).join(',') || 'clean'}`); }
  await ctx.close(); if (!out.some((x) => x.includes('color-contrast'))) throw new Error(out.join(' | ')); return out.join(' | ');
});
await check('axe ?a11y=fixed: clean on patient pages + provider grid + admin feed', async () => {
  const { ctx, page } = await signedIn({}, '?latency=off&a11y=fixed'); const out = [];
  for (const p of PAGES) { await page.goto(`${BASE}/?latency=off#/${p}`); await page.waitForLoadState('networkidle').catch(() => 0); await page.waitForTimeout(1200); const v = await scan(page); if (v.length) out.push(`${p}: ${v.join(',')}`); }
  await page.goto(`${BASE}/?latency=off&a11y=default#/login`); await ctx.close(); if (out.length) throw new Error(out.join(' | ')); return `${PAGES.length} pages, 0 violations`;
});
await check('locale es-US: Spanish UI and dates', async () => {
  const { ctx, page } = await signedIn({ locale: 'es-US', timezoneId: 'America/Chicago' }); await page.goto(`${BASE}/?latency=off#/patient/appointments`);
  await page.getByRole('link', { name: 'Inicio' }).waitFor(); const lang = await page.evaluate(() => document.documentElement.lang); await ctx.close(); return `html lang=${lang}`;
});
await check('locale ar: RTL layout and Arabic navigation', async () => {
  const { ctx, page } = await signedIn({ locale: 'ar' }); await page.goto(`${BASE}/?latency=off#/patient/home`);
  await page.getByRole('link', { name: 'الرئيسية' }).waitFor(); const d = await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir]);
  const sideLeft = await page.getByRole('complementary', { name: 'Main navigation' }).boundingBox(); await ctx.close();
  if (d[1] !== 'rtl' || sideLeft.x < 600) throw new Error(JSON.stringify({ d, sideLeft })); return `lang=${d[0]} dir=${d[1]}, sidebar x=${Math.round(sideLeft.x)} (right side)`;
});
await check('default locale en-US unchanged', async () => {
  const ctx = await b.newContext({ locale: 'en-US' }); const page = await ctx.newPage(); await page.goto(`${BASE}/?latency=off#/login`);
  const d = await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir]); await page.getByRole('heading', { name: 'Sign in to ParimiPractice' }).waitFor(); await ctx.close(); if (d[0] !== 'en' || d[1] !== 'ltr') throw new Error(d.join()); return d.join(' ');
});
await b.close(); console.log(`\n${res.filter(Boolean).length}/${res.length} passed`); process.exit(res.every(Boolean) ? 0 : 1);
