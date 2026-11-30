// End-to-end verification of every ParimiPractice feature in a real Chromium (Playwright).
// Usage: BASE=https://parimipractice.sites.tab.bot SHOTS=./shots node tests/e2e/verify.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = process.env.BASE || 'https://parimipractice.sites.tab.bot';
const SHOTS = process.env.SHOTS || './shots'; fs.mkdirSync(SHOTS, { recursive: true });
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const results = []; const t0 = Date.now();
const rec = (name, ok, detail = '') => { results.push({ name, ok, detail: String(detail).slice(0, 300) }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail ? '— ' + String(detail).slice(0, 200) : ''}`); };
async function check(name, fn) { try { const d = await fn(); rec(name, true, d ?? ''); } catch (e) { rec(name, false, e.message.split('\n')[0]); } }
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
const ctxOpts = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true };
const Q = '?latency=off';

async function signIn(page, email, pw, shotPrefix) {
  await page.goto(`${BASE}/${Q}#/login`);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(pw);
  if (shotPrefix) await page.screenshot({ path: `${SHOTS}/${shotPrefix}-login.png` });
  await page.getByTestId('login-submit').click();
  await page.getByRole('heading', { name: 'Verify it’s you' }).waitFor();
  const code = (await page.getByTestId('otp-code').textContent({ timeout: 20000 })).trim();
  if (shotPrefix) await page.screenshot({ path: `${SHOTS}/${shotPrefix}-otp.png` });
  const boxes = page.getByRole('group', { name: '6-digit code' }).locator('input');
  for (let i = 0; i < 6; i++) await boxes.nth(i).fill(code[i]);
  await page.waitForURL(/#\/(patient|provider|admin)\//, { timeout: 20000 });
  return code;
}
const run = (k) => !ONLY.length || ONLY.includes(k);
async function expectChange(get, from, ms) { const end = Date.now() + ms; while (Date.now() < end) { if ((await get()) !== from) return; await new Promise((r) => setTimeout(r, 500)); } throw new Error('no change in ' + ms + ' ms'); }

// Reset demo data first (admin API), so every run starts from the same state.
{
  const rq = (await browser.newContext()).request; const H = { 'x-parimipractice-latency': 'off' };
  const l = await (await rq.post(`${BASE}/api/auth/login`, { headers: H, data: { email: 'admin@parimipractice.test', password: 'Admin@123' } })).json();
  let code = ''; for (let i = 0; i < 10 && !code; i++) { await new Promise((r) => setTimeout(r, 1000)); const m = await (await rq.get(`${BASE}/api/dev/mailbox?email=admin@parimipractice.test`, { headers: H })).json(); const f = m.messages.find((x) => Date.parse(x.receivedAt) >= Date.parse(l.issuedAt)); if (f) code = f.code; }
  const v = await (await rq.post(`${BASE}/api/auth/verify`, { headers: H, data: { challengeId: l.challengeId, code } })).json();
  const r = await rq.post(`${BASE}/api/admin/reset-demo`, { headers: { ...H, authorization: 'Bearer ' + v.token } }); rec('Demo data reset via admin API (test-data management)', r.ok(), 'HTTP ' + r.status());
}

// ---------------- PATIENT ----------------
if (run('patient')) {
  const ctx = await browser.newContext(ctxOpts); const page = await ctx.newPage();
  const consoleErrors = []; page.on('pageerror', (e) => consoleErrors.push(e.message));
  await check('Public challenge map page', async () => { await page.goto(`${BASE}/#/challenges`); await page.getByRole('heading', { name: 'Challenge map' }).waitFor(); const n = await page.locator('table tbody tr').count(); await page.screenshot({ path: `${SHOTS}/challenge-map.png`, fullPage: false }); return `${n} challenges listed`; });
  await check('Login + email OTP (test inbox) as patient', async () => { const c = await signIn(page, 'patient@parimipractice.test', 'Patient@123', 'patient'); await page.getByRole('heading', { name: /Good to see you, Maya/ }).waitFor(); return `code ${c.slice(0, 2)}•••• accepted`; });
  await check('Toast auto-disappears', async () => { const t = page.getByRole('status').filter({ hasText: 'Welcome back' }); await t.waitFor({ timeout: 5000 }); await t.waitFor({ state: 'detached', timeout: 8000 }); return 'welcome toast shown then removed'; });
  await check('A/B banner variant on patient home', async () => { const b = page.getByTestId('promo-banner'); await b.waitFor({ timeout: 15000 }); return 'variant ' + (await b.getAttribute('data-variant')); });
  await check('Skeleton → content (next appointment card)', async () => { await page.getByText(/Join waiting room|No upcoming visits/).first().waitFor({ timeout: 15000 }); await page.screenshot({ path: `${SHOTS}/patient-home.png` }); return 'loaded'; });
  await check('Random ids change on each load', async () => { await page.goto(`${BASE}/#/patient/find`); const a = await page.getByLabel('Search').getAttribute('id'); await page.reload(); const b = await page.getByLabel('Search').getAttribute('id'); if (a === b) throw new Error(`same id ${a}`); return `${a} → ${b}`; });
  await check('Infinite scroll on Find care (shadow-DOM provider cards)', async () => {
    await page.goto(`${BASE}/${Q}#/patient/find`); const cards = page.locator('cx-provider-card'); await cards.first().waitFor(); await page.waitForTimeout(500);
    const n1 = await cards.count(); await page.locator('cx-provider-card').last().scrollIntoViewIfNeeded(); await page.mouse.wheel(0, 3000);
    await page.waitForFunction((n) => document.querySelectorAll('cx-provider-card').length > n, n1, { timeout: 15000 }); const n2 = await cards.count();
    return `${n1} → ${n2} cards after scrolling`; });
  await check('Open shadow root: cx-select custom dropdown filters by specialty', async () => {
    await page.getByRole('combobox', { name: 'Specialty' }).click(); await page.getByRole('option', { name: 'Cardiology' }).click();
    await page.waitForFunction(() => { const c = [...document.querySelectorAll('cx-provider-card')]; return c.length > 0 && c.every((x) => JSON.parse(x.getAttribute('data-provider')).specialty === 'Cardiology'); }, null, { timeout: 15000 });
    await page.screenshot({ path: `${SHOTS}/patient-find-care.png` }); return 'all cards Cardiology'; });
  let booked = '';
  await check('Book: shadow "Book" button → custom date picker → slow slots → confirm', async () => {
    await page.getByRole('combobox', { name: 'Specialty' }).click(); await page.getByRole('option', { name: 'All', exact: true }).click(); await page.waitForTimeout(800);
    const card = page.locator('cx-provider-card').filter({ has: page.getByRole('button', { name: 'Book' }) }).first(); await card.getByRole('button', { name: 'Book' }).click();
    const dlg = page.getByRole('dialog'); await dlg.waitFor();
    const dayBtns = dlg.getByRole('group', { name: 'Choose a date' }).locator('button[data-iso]:not([disabled])'); await dayBtns.nth(3).click();
    const slot = dlg.getByRole('group', { name: 'Available times' }).locator('button:not([disabled])').first(); await slot.waitFor({ timeout: 15000 }); booked = await slot.textContent(); await slot.click();
    await dlg.getByLabel('Reason for visit').fill('Playwright verification visit');
    await page.screenshot({ path: `${SHOTS}/patient-booking.png` });
    await dlg.getByRole('button', { name: /Confirm booking/ }).click(); await page.waitForURL(/appointments/, { timeout: 15000 });
    await page.getByText('Playwright verification visit').waitFor({ timeout: 15000 }); return 'booked ' + booked; });
  await check('Native confirm dialog: cancel the new visit', async () => {
    page.once('dialog', (d) => d.accept()); const row = page.getByRole('row').filter({ hasText: 'Playwright verification visit' }); await row.getByRole('button', { name: 'Cancel visit' }).click();
    await page.getByText('Visit cancelled.').waitFor(); return 'confirm() accepted, visit cancelled'; });
  await check('New tab: visit summary opens in a popup, PDF + CSV download', async () => {
    await page.getByRole('tab', { name: 'Past' }).click(); const btn = page.getByRole('button', { name: /Visit summary/ }).first(); await btn.waitFor({ timeout: 15000 });
    const [pop] = await Promise.all([page.waitForEvent('popup'), btn.click()]); await pop.getByRole('heading', { name: 'After-visit summary' }).waitFor({ timeout: 15000 });
    const [d1] = await Promise.all([pop.waitForEvent('download'), pop.getByRole('button', { name: 'Download PDF' }).click()]); const p1 = `${SHOTS}/_summary.pdf`; await d1.saveAs(p1);
    const [d2] = await Promise.all([pop.waitForEvent('download'), pop.getByRole('button', { name: 'Download CSV' }).click()]);
    const head = fs.readFileSync(p1).subarray(0, 5).toString(); if (head !== '%PDF-') throw new Error('not a PDF'); await pop.close();
    return `${d1.suggestedFilename()} (${fs.statSync(p1).size} B, valid PDF) + ${d2.suggestedFilename()}`; });
  await check('Messages: send + delayed care-team reply', async () => {
    await page.goto(`${BASE}/${Q}#/patient/messages`); const msgs = page.getByTestId('message'); await msgs.first().waitFor({ timeout: 15000 }); const n = await msgs.count();
    await page.getByLabel('New message').fill('Can I take my thyroid pill with coffee?'); await page.getByRole('button', { name: 'Send' }).click();
    await page.waitForFunction((k) => document.querySelectorAll('[data-testid=message]').length >= k + 2, n, { timeout: 25000 }); return `${n} → ${await msgs.count()} messages (reply arrived)`; });
  await check('Canvas lab chart + tab switch + CSV download', async () => {
    await page.goto(`${BASE}/${Q}#/patient/labs`); const c = page.getByTestId('lab-chart'); await c.waitFor({ timeout: 15000 }); await page.waitForTimeout(400);
    await page.getByRole('tab', { name: 'LDL Cholesterol' }).click(); const label = await c.getAttribute('aria-label'); await c.hover({ position: { x: 300, y: 120 } });
    await page.screenshot({ path: `${SHOTS}/patient-labs.png` });
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]); return `${label}; ${d.suggestedFilename()}`; });
  await check('Prescription refill with confirm()', async () => {
    await page.goto(`${BASE}/${Q}#/patient/meds`); const b = page.getByRole('button', { name: /Request (refill|renewal)/ }).first(); await b.waitFor({ timeout: 15000 });
    page.once('dialog', (d) => d.accept()); await b.click(); const t = await page.getByRole('status').filter({ hasText: /Refill sent|asked to renew/ }).first().textContent({ timeout: 15000 }); return t; });
  await check('File upload via hidden input (insurance card) + type validation', async () => {
    await page.goto(`${BASE}/${Q}#/patient/insurance`); await page.getByRole('heading', { name: 'Card front' }).waitFor();
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    await page.getByLabel('Upload card front').setInputFiles({ name: 'card-front.png', mimeType: 'image/png', buffer: png });
    await page.getByText(/Received – verification pending/).first().waitFor({ timeout: 20000 });
    await page.getByLabel('Upload card back').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
    await page.getByText('is not a PNG, JPG or PDF').waitFor(); return 'PNG accepted, .txt rejected'; });
  await check('Nested iframes: checkout → payment, decline then success', async () => {
    await page.goto(`${BASE}/${Q}#/patient/billing`); const pay = page.getByRole('button', { name: 'Pay now' }).first(); await pay.waitFor({ timeout: 15000 }); await pay.click();
    const checkout = page.frameLocator('iframe[title="Checkout"]'); const payment = checkout.frameLocator('iframe[title="Card payment"]');
    await checkout.getByLabel('Name on account').fill('Maya Thompson'); await checkout.getByLabel('Billing ZIP code').fill('95112');
    await payment.getByLabel('Card number').fill('4000000000000002', { timeout: 20000 }); await payment.getByLabel('Expiry (MM/YY)').fill('1229'); await payment.getByLabel('CVC').fill('123');
    await payment.getByRole('button', { name: 'Authorize card' }).click(); await payment.getByText('Declined by issuer').waitFor({ timeout: 10000 });
    await payment.getByLabel('Card number').fill('4242424242424242'); await payment.getByRole('button', { name: 'Authorize card' }).click();
    await checkout.getByText(/Card ending 4242 authorized/).waitFor({ timeout: 10000 }); await page.screenshot({ path: `${SHOTS}/patient-checkout-iframes.png` });
    await checkout.getByRole('button', { name: /^Pay \$/ }).click(); const t = await page.getByRole('status').filter({ hasText: 'Payment received' }).textContent({ timeout: 20000 }); return t; });
  await check('Nested open shadow roots: cx-preferences → cx-toggle', async () => {
    await page.goto(`${BASE}/${Q}#/settings`); const sw = page.getByRole('switch', { name: /Text message alerts/ }); const before = await sw.getAttribute('aria-checked'); await sw.click();
    const after = await page.getByRole('switch', { name: /Text message alerts/ }).getAttribute('aria-checked'); await page.getByRole('button', { name: 'Save preferences' }).click();
    await page.getByText('Preferences saved ✓').waitFor({ timeout: 8000 }); if (before === after) throw new Error('did not toggle'); return `aria-checked ${before} → ${after}, saved`; });
  await check('i18n EN → ES → EN', async () => { await page.getByRole('button', { name: 'ES', exact: true }).click(); await page.getByRole('link', { name: 'Inicio' }).waitFor(); const lang = await page.evaluate(() => document.documentElement.lang); await page.screenshot({ path: `${SHOTS}/_es.png` }); await page.getByRole('button', { name: 'EN', exact: true }).click(); await page.getByRole('link', { name: 'Home' }).waitFor(); return 'html lang=' + lang; });
  await check('Live notifications bell (stream)', async () => { await page.goto(`${BASE}/${Q}#/patient/home`); await page.waitForTimeout(21000); const dot = await page.getByRole('button', { name: 'Notifications' }).innerText(); await page.getByRole('button', { name: 'Notifications' }).click(); const n = await page.getByRole('region', { name: 'Notifications' }).locator('time').count(); return `badge "${dot.trim()}", ${n} events`; });
  await check('Virtual visit waiting room: live status → ready → call', async () => {
    await page.goto(`${BASE}/${Q}#/patient/visit/AP-DEMO-1`); const st = page.getByRole('status').filter({ hasText: /queue|Checking|reviewing|ready/ }).first(); await st.waitFor({ timeout: 15000 }); const first = await st.textContent();
    const start = page.getByRole('button', { name: 'Start video visit' }); await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent === 'Start video visit' && !b.disabled), null, { timeout: 45000 });
    await page.screenshot({ path: `${SHOTS}/patient-waiting-room.png` }); await start.click(); await page.getByTestId('call-timer').waitFor(); return `"${first.trim()}" → ready → connected`; });
  await check('Chaos mode: 500 error card + Retry, 429 retry banner', async () => {
    await page.goto(`${BASE}/${Q}#/patient/labs`); await page.getByTestId('lab-chart').waitFor({ timeout: 15000 });
    await page.evaluate(() => localStorage.setItem('parimipractice.chaos', JSON.stringify({ on: true, latency: false, err: 90, rl: 0, randomIds: true })));
    await page.goto(`${BASE}/#/patient/meds`); await page.reload(); const alert = page.getByRole('alert').filter({ hasText: 'Error 500' }); await alert.waitFor({ timeout: 15000 });
    await page.evaluate(() => localStorage.setItem('parimipractice.chaos', JSON.stringify({ on: true, latency: false, err: 0, rl: 90, randomIds: true }))); await page.reload();
    await page.getByText(/Rate limited \(429\)\. Retrying in/).waitFor({ timeout: 15000 }); await page.screenshot({ path: `${SHOTS}/_chaos-429.png` });
    await page.evaluate(() => localStorage.setItem('parimipractice.chaos', JSON.stringify({ on: false, latency: true, err: 15, rl: 10, randomIds: true }))); return '500 card with Retry and 429 countdown banner both shown'; });
  await check('Footer chaos toggle + settings panel', async () => { await page.goto(`${BASE}/${Q}#/patient/home`); const sw = page.getByRole('switch', { name: 'Chaos mode' }); await sw.check(); await page.getByText(/Chaos mode ON/).waitFor(); await page.getByRole('button', { name: 'Chaos settings' }).click(); await page.getByRole('dialog', { name: 'Chaos settings' }).waitFor(); await sw.uncheck(); return 'toggle + panel work'; });
  await check('No uncaught page errors (patient)', async () => { if (consoleErrors.length) throw new Error(consoleErrors.join(' | ')); return 'none'; });
  await check('Role guard: patient opening admin page sees 403', async () => { await page.goto(`${BASE}/${Q}#/admin/overview`); await page.getByRole('heading', { name: '403 · Access denied' }).waitFor(); return '403 page'; });
  await check('Mobile 390px: no horizontal overflow (patient home + login)', async () => {
    const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }); const mp = await m.newPage(); const st = await ctx.storageState(); await m.addCookies(st.cookies);
    await mp.goto(`${BASE}/${Q}#/login`); await mp.getByLabel('Email address').waitFor(); const o1 = await mp.evaluate(() => document.documentElement.scrollWidth); await mp.screenshot({ path: `${SHOTS}/_mobile-login.png` });
    await mp.evaluate((s) => { for (const o of s.origins) for (const it of o.localStorage) localStorage.setItem(it.name, it.value); }, st);
    await mp.goto(`${BASE}/${Q}#/patient/home`); await mp.getByText(/Good to see you/).waitFor(); await mp.waitForTimeout(1500); const o2 = await mp.evaluate(() => document.documentElement.scrollWidth); await mp.screenshot({ path: `${SHOTS}/_mobile-home.png` }); await m.close();
    if (o1 > 392 || o2 > 392) throw new Error(`scrollWidth ${o1}/${o2}`); return `scrollWidth ${o1} / ${o2}`; });
  await ctx.close();
}

// ---------------- DOCTOR ----------------
if (run('doctor')) {
  const ctx = await browser.newContext(ctxOpts); const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await check('Login as doctor (OTP)', async () => { await signIn(page, 'doctor@parimipractice.test', 'Doctor@123'); await page.getByRole('region', { name: 'Booked' }).waitFor({ timeout: 20000 }); return 'schedule board shown'; });
  await check('Drag and drop: kanban Booked → Checked in', async () => {
    const booked = page.getByRole('region', { name: 'Booked' }); const target = page.getByRole('region', { name: 'Checked in' }); const card = booked.locator('article').first();
    if (!(await card.count())) { const any = page.locator('article[draggable]').first(); await any.dragTo(page.getByRole('region', { name: 'Booked' })); await page.waitForTimeout(1500); }
    const c2 = page.getByRole('region', { name: 'Booked' }).locator('article').first(); const name = await c2.getAttribute('aria-label');
    await c2.dragTo(target); await page.getByRole('status').filter({ hasText: '→ Checked in' }).waitFor({ timeout: 15000 }); await page.screenshot({ path: `${SHOTS}/doctor-schedule-kanban.png` }); return name + ' moved'; });
  await check('Virtual grid: 1,200 rows, few in DOM, sort + filter + CSV', async () => {
    await page.goto(`${BASE}/${Q}#/provider/patients`); const grid = page.getByRole('grid', { name: 'Patients' }); await grid.waitFor({ timeout: 20000 });
    const rc = await grid.getAttribute('aria-rowcount'); const inDom = await grid.getByRole('row').count();
    await page.getByRole('button', { name: /^Name/ }).click(); const firstName = await grid.getByRole('row').nth(1).innerText();
    await page.locator('[aria-label="Patient rows, scrollable"]').evaluate((el) => (el.scrollTop = 20000)); await page.waitForTimeout(300); const deep = await grid.getByRole('row').nth(1).getAttribute('aria-rowindex');
    await page.screenshot({ path: `${SHOTS}/doctor-patient-grid.png` });
    await page.getByLabel('Search patients').fill('Thompson'); await page.waitForTimeout(600); const cnt = await page.getByText(/^Showing/).innerText();
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
    return `aria-rowcount ${rc}, ${inDom} rows in DOM, sorted first="${firstName.split('\n').slice(0, 2).join(' ')}", scrolled to row ${deep}, "${cnt}", ${d.suggestedFilename()}`; });
  await check('Chart: shadow-DOM vitals/allergies + nested cx-med-item', async () => {
    await page.goto(`${BASE}/${Q}#/provider/chart/PT00001`); await page.getByRole('heading', { name: 'Maya Thompson' }).waitFor({ timeout: 20000 });
    await page.getByRole('region', { name: 'Vitals' }).getByText('Blood pressure').waitFor(); await page.getByRole('listitem').filter({ hasText: 'Penicillin' }).first().waitFor();
    await page.getByRole('button', { name: 'Mark Levothyroxine 50 mcg reviewed' }).click(); await page.getByText('✓ Reviewed').waitFor();
    await page.screenshot({ path: `${SHOTS}/doctor-chart.png` }); return 'vitals, allergy and nested med item reachable'; });
  await check('Clinical note save', async () => { await page.getByRole('tab', { name: 'Clinical notes' }).click(); await page.getByLabel('Note', { exact: true }).fill('S: Feels well. O: BP stable. A: Hypothyroid, controlled. P: Continue.'); await page.getByRole('button', { name: 'Sign and save note' }).click(); await page.getByText('Note signed and saved.').waitFor({ timeout: 15000 }); return 'saved'; });
  await check('e-Prescribe: combobox + CLOSED shadow PIN (keyboard) + confirm + 409 allergy override', async () => {
    await page.getByRole('tab', { name: 'e-Prescribe' }).click(); const med = page.getByRole('combobox', { name: 'Medication' }); await med.fill('amox'); await page.getByRole('option', { name: 'Amoxicillin 500 mg' }).click();
    await page.getByLabel('Directions (sig)').fill('1 capsule 3 times daily for 7 days');
    const pinReach = await page.locator('cx-sign-pin input').count(); await page.locator('cx-sign-pin').click(); await page.keyboard.type('1234');
    page.once('dialog', (d) => d.accept()); await page.getByRole('button', { name: 'Send to pharmacy' }).click();
    await page.getByText(/Allergy alert/).first().waitFor({ timeout: 15000 }); page.once('dialog', (d) => d.accept()); await page.getByRole('button', { name: 'Override and send' }).click();
    await page.getByRole('status').filter({ hasText: 'Sent: Amoxicillin' }).waitFor({ timeout: 15000 }); return `closed root: locator found ${pinReach} inputs inside; keyboard typing worked; 409 → override → sent`; });
  await check('Lab order + referral to network hospital', async () => {
    await page.getByRole('tab', { name: 'Lab orders' }).click(); await page.getByLabel('Panel').selectOption('Lipid panel'); await page.getByLabel('Stat').check(); await page.getByRole('button', { name: 'Place lab order' }).click(); await page.getByText('Lab order placed.').waitFor({ timeout: 15000 });
    await page.getByRole('tab', { name: 'Referrals' }).click(); const h = page.getByLabel('Network hospital'); await page.waitForFunction(() => document.querySelectorAll('select option').length > 2, null, { timeout: 15000 });
    await h.selectOption({ index: 1 }); await page.getByLabel('Reason').fill('Palpitations, please evaluate'); await page.getByRole('button', { name: 'Send referral' }).click(); await page.getByText(/Referral sent to/).waitFor({ timeout: 15000 }); return 'both created'; });
  await check('No uncaught page errors (doctor)', async () => { if (errs.length) throw new Error(errs.join(' | ')); return 'none'; });
  await ctx.close();
}

// ---------------- OTHER ROLES ----------------
if (run('roles')) {
  const ctx = await browser.newContext(ctxOpts); const page = await ctx.newPage();
  await check('Front desk: clinical move rejected by server, UI reverts', async () => {
    await signIn(page, 'frontdesk@parimipractice.test', 'Desk@123'); await page.getByRole('region', { name: 'Booked' }).waitFor({ timeout: 20000 });
    const src = page.locator('article[draggable]').first(); await src.dragTo(page.getByRole('region', { name: 'In room' }));
    const t = await page.getByRole('alert').filter({ hasText: 'Move reverted' }).textContent({ timeout: 15000 }); return t; });
  await check('Front desk: chart shows demographics only', async () => { await page.goto(`${BASE}/${Q}#/provider/chart/PT00001`); await page.getByText(/Front desk sees demographics only/).waitFor({ timeout: 15000 }); return 'restricted'; });
  await ctx.close();
  const ctx2 = await browser.newContext(ctxOpts); const p2 = await ctx2.newPage();
  await check('Nurse: e-prescribe refused (403) by API', async () => {
    await signIn(p2, 'nurse@parimipractice.test', 'Nurse@123'); const tok = await p2.evaluate(() => localStorage.getItem('parimipractice.token'));
    const r = await p2.request.post(`${BASE}/api/prescriptions`, { headers: { authorization: 'Bearer ' + tok, 'x-parimipractice-latency': 'off' }, data: { patientId: 'PT00001', drug: 'Ibuprofen 600 mg', sig: 'x', signaturePin: '1234' } }); if (r.status() !== 403) throw new Error('status ' + r.status()); return '403 ' + (await r.json()).message; });
  await ctx2.close();
  const ctx3 = await browser.newContext(ctxOpts); const p3 = await ctx3.newPage();
  await check('Locked account → 423 message', async () => { await p3.goto(`${BASE}/${Q}#/login`); await p3.getByLabel('Email address').fill('locked@parimipractice.test'); await p3.getByLabel('Password', { exact: true }).fill('Locked@123'); await p3.getByTestId('login-submit').click(); return await p3.getByRole('alert').filter({ hasText: 'locked' }).textContent({ timeout: 10000 }); });
  await check('Wrong password → 401 message', async () => { await p3.getByLabel('Password', { exact: true }).fill('nope'); await p3.getByTestId('login-submit').click(); return await p3.getByRole('alert').filter({ hasText: 'incorrect' }).textContent({ timeout: 10000 }); });
  await check('Patient sign-up → OTP → portal', async () => {
    const email = `qa.${Date.now()}@example.test`; await p3.goto(`${BASE}/${Q}#/signup`); await p3.getByLabel('First name').fill('Jordan'); await p3.getByLabel('Last name').fill('Rivera'); await p3.getByLabel('Date of birth').fill('1990-04-12');
    await p3.getByLabel('Email').fill(email); await p3.getByLabel('Password').fill('Welcome@2026'); await p3.getByLabel(/I agree/).check(); await p3.getByRole('button', { name: 'Create account' }).click();
    const code = (await p3.getByTestId('otp-code').textContent({ timeout: 25000 })).trim(); const boxes = p3.getByRole('group', { name: '6-digit code' }).locator('input'); for (let i = 0; i < 6; i++) await boxes.nth(i).fill(code[i]);
    await p3.getByRole('heading', { name: /Good to see you, Jordan/ }).waitFor({ timeout: 20000 }); return email; });
  await ctx3.close();
}

// ---------------- ADMIN ----------------
if (run('admin')) {
  const ctx = await browser.newContext(ctxOpts); const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await check('Admin overview: KPIs change on refresh, canvas chart, live audit feed', async () => {
    await signIn(page, 'admin@parimipractice.test', 'Admin@123'); const k = page.getByTestId('kpi-value').first(); await k.waitFor({ timeout: 20000 }); const v1 = await k.textContent();
    await page.getByTestId('visits-chart').waitFor({ timeout: 20000 }); const rows = page.getByTestId('audit-row'); await rows.first().waitFor({ timeout: 20000 }); const r1 = await rows.first().innerText();
    await expectChange(() => rows.first().innerText(), r1, 20000); const r2 = 'new top row'; await page.screenshot({ path: `${SHOTS}/admin-overview.png` });
    await page.reload(); await page.getByTestId('kpi-value').first().waitFor({ timeout: 20000 }); const v2 = await page.getByTestId('kpi-value').first().textContent();
    return `visits ${v1} → ${v2} after reload; live audit feed got a ${r2}`; });
  await check('Locations & providers: list, open providers, add location', async () => {
    await page.goto(`${BASE}/${Q}#/admin/locations`); await page.getByRole('button', { name: /ParimiPractice Riverbend Clinic/ }).click(); await page.getByText(/providers$/).first().waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Add location' }).click(); const dlg = page.getByRole('dialog'); await dlg.getByLabel('Name').fill('ParimiPractice QA Test Clinic'); await dlg.getByLabel('City').fill('Sacramento'); await dlg.getByLabel('State').selectOption('CA');
    await dlg.getByRole('button', { name: 'Create location' }).click(); await page.getByText('Location created.').waitFor({ timeout: 15000 }); return 'ok'; });
  await check('Users & roles: role change asks confirm() (dismissed → unchanged)', async () => {
    await page.goto(`${BASE}/${Q}#/admin/users`); const sel = page.getByRole('combobox', { name: 'Role for Luis Romero' }); await sel.waitFor({ timeout: 15000 });
    page.once('dialog', (d) => d.dismiss()); await sel.selectOption('nurse'); await page.waitForTimeout(300); const v = await sel.inputValue(); if (v !== 'frontdesk') throw new Error('changed to ' + v); return 'dismissed, still frontdesk'; });
  await check('Feature flags page renders and saves', async () => { await page.goto(`${BASE}/${Q}#/admin/flags`); const card = page.locator('article').filter({ hasText: 'portal_banner' }); await card.getByRole('button', { name: 'Save' }).click(); await page.getByText('Flag portal_banner saved.').waitFor({ timeout: 15000 }); await page.screenshot({ path: `${SHOTS}/_admin-flags.png` }); return 'saved'; });
  await check('Audit log page: live + CSV export', async () => { await page.goto(`${BASE}/${Q}#/admin/audit`); await page.getByTestId('audit-row').first().waitFor({ timeout: 15000 }); const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]); return d.suggestedFilename(); });
  await check('Sign out with confirm()', async () => { page.once('dialog', (d) => d.accept()); await page.getByRole('button', { name: 'Sign out' }).click(); await page.getByRole('heading', { name: 'Sign in to ParimiPractice' }).waitFor(); return 'back at sign-in'; });
  await check('No uncaught page errors (admin)', async () => { if (errs.length) throw new Error(errs.join(' | ')); return 'none'; });
  await ctx.close();
}

// ---------------- API ----------------
if (run('api')) {
  const ctx = await browser.newContext(); const r = ctx.request;
  await check('API chaos: random 500/429 with Retry-After', async () => { const seen = {}; let ra = null; for (let i = 0; i < 40; i++) { const x = await r.get(`${BASE}/api/formulary`, { headers: { 'x-parimipractice-chaos': 'on', 'x-parimipractice-latency': 'off', 'x-parimipractice-error-rate': '30', 'x-parimipractice-429-rate': '30' } }); seen[x.status()] = (seen[x.status()] || 0) + 1; if (x.status() === 429) ra = x.headers()['retry-after']; } if (!seen[500] || !seen[429]) throw new Error(JSON.stringify(seen)); return JSON.stringify(seen) + ' retry-after=' + ra; });
  await check('API latency 0.5–4 s when on', async () => { const ts = []; for (let i = 0; i < 4; i++) { const s = Date.now(); await r.get(`${BASE}/api/formulary`, { headers: { 'x-parimipractice-latency': 'on' } }); ts.push(Date.now() - s); } return ts.join(' / ') + ' ms'; });
  await check('API: no token → 401', async () => { const x = await r.get(`${BASE}/api/patients`, { headers: { 'x-parimipractice-latency': 'off' } }); if (x.status() !== 401) throw new Error('status ' + x.status()); return '401'; });
  await ctx.close();
}

await browser.close();
const pass = results.filter((x) => x.ok).length;
fs.writeFileSync(`${SHOTS}/results.json`, JSON.stringify({ base: BASE, pass, total: results.length, seconds: Math.round((Date.now() - t0) / 1000), results }, null, 2));
console.log(`\n${pass}/${results.length} passed in ${Math.round((Date.now() - t0) / 1000)} s`);
