// Public pages: sign in (+ MFA with test inbox), patient sign-up, challenge map.
import { cx, esc, $, R, api, session, toast, LOGO, User, sleep } from '../core';
import { t, getLang, setLang } from '../i18n';
import { addRoute, homeFor, navigate, onLeave } from '../app';

const DEMO = [
  ['Patient', 'patient@parimipractice.test', 'Patient@123'], ['Doctor', 'doctor@parimipractice.test', 'Doctor@123'], ['Nurse', 'nurse@parimipractice.test', 'Nurse@123'],
  ['Front desk', 'frontdesk@parimipractice.test', 'Desk@123'], ['Admin', 'admin@parimipractice.test', 'Admin@123'], ['Locked', 'locked@parimipractice.test', 'Locked@123'],
];

function authLayout(el: HTMLElement, form: string) {
  const ids = R('en', 'es');
  el.innerHTML = `<div class="${cx('auth')}"><section class="${cx('authart')}" aria-label="About ParimiPractice">
      <a class="${cx('brand')}" href="#/login" style="padding:0">${LOGO}<span>ParimiPractice<small>${t('app.tag')}</small></span></a>
      <h2>Primary care, specialists and network hospitals, in one connected portal.</h2>
      <ul><li>Book in-person or video visits across 20 locations in 12 states</li><li>Message your care team, see lab results and refill prescriptions</li><li>Clinicians: schedule board, charts, e-prescribing and referrals</li><li>Operations: locations, roles, audit trail and feature flags</li></ul>
      <p style="margin-top:auto;font-size:12px;opacity:.75">ParimiPractice is a fictional training application. Not a real medical service. All people and data are invented.</p></section>
    <main class="${cx('authform')}" id="main"><div class="${cx('row spread')}"><span></span><div class="${cx('lang')}" role="group" aria-label="Language"><button id="${ids.en}" aria-pressed="${getLang() === 'en'}">EN</button><button id="${ids.es}" aria-pressed="${getLang() === 'es'}">ES</button></div></div>${form}</main></div>`;
  $(ids.en).onclick = () => { setLang('en'); navigate(); };
  $(ids.es).onclick = () => { setLang('es'); navigate(); };
}

addRoute({ path: '/login', roles: 'public', title: 'login.title', shell: false, render: (el) => {
  if (session.user) { location.replace(homeFor(session.user.role)); return; }
  const ids = R('form', 'email', 'pw', 'submit', 'err', 'show');
  authLayout(el, `<div><h1>${t('login.title')}</h1><p class="${cx('muted')}">${t('login.sub')}</p></div>
    <form id="${ids.form}" class="${cx('stack')}" novalidate>
      <div class="${cx('field')}"><label for="${ids.email}">${t('login.email')}</label><input class="${cx('input')}" id="${ids.email}" name="email" type="email" autocomplete="username" required></div>
      <div class="${cx('field')}"><label for="${ids.pw}">${t('login.password')}</label><input class="${cx('input')}" id="${ids.pw}" name="password" type="password" autocomplete="current-password" required>
        <label class="${cx('small muted')}"><input type="checkbox" id="${ids.show}"> Show password</label></div>
      <div id="${ids.err}" class="${cx('err')}" role="alert" aria-live="assertive"></div>
      <button class="${cx('btn primary')}" id="${ids.submit}" type="submit" data-testid="login-submit">${t('login.submit')}</button>
      <a href="#/signup">${t('login.signup')}</a>
    </form>
    <div class="${cx('demo')}"><b class="${cx('small')}">${t('login.demo')}</b><table><tbody>${DEMO.map(([r, e, p]) => `<tr><td>${r}</td><td><code>${e}</code></td><td><code>${p}</code></td><td><button type="button" data-fill="${e}|${p}" aria-label="Use ${r} account">Use</button></td></tr>`).join('')}</tbody></table>
    <p class="${cx('small muted')}" style="margin:6px 0 0">Every sign-in sends a one-time code to the test inbox (top right).</p></div>`);
  el.querySelectorAll<HTMLButtonElement>('[data-fill]').forEach((b) => (b.onclick = () => { const [e, p] = b.dataset.fill!.split('|'); ($(ids.email) as HTMLInputElement).value = e; ($(ids.pw) as HTMLInputElement).value = p; }));
  ($(ids.show) as HTMLInputElement).onchange = (e) => (($(ids.pw) as HTMLInputElement).type = (e.target as HTMLInputElement).checked ? 'text' : 'password');
  $(ids.form).onsubmit = async (e) => {
    e.preventDefault(); const email = ($(ids.email) as HTMLInputElement).value.trim(); const password = ($(ids.pw) as HTMLInputElement).value; const err = $(ids.err); err.textContent = '';
    if (!email || !password) { err.textContent = 'Enter your email and password.'; return; }
    const btn = $(ids.submit) as HTMLButtonElement; btn.disabled = true; btn.innerHTML = `<span class="${cx('spinner')}"></span> Signing in…`;
    try { const r = await api('POST', '/auth/login', { email, password }); sessionStorage.setItem('parimipractice.mfa', JSON.stringify({ ...r, email })); location.hash = '#/verify'; }
    catch (x: any) { err.textContent = x.message; btn.disabled = false; btn.textContent = t('login.submit'); }
  };
} });

addRoute({ path: '/verify', roles: 'public', title: 'otp.title', shell: false, render: (el) => {
  const mfa = JSON.parse(sessionStorage.getItem('parimipractice.mfa') || 'null'); if (!mfa) { location.replace('#/login'); return; }
  const ids = R('form', 'err', 'submit', 'resend', 'timer', 'inbox', 'mails');
  authLayout(el, `<div><h1>${t('otp.title')}</h1><p class="${cx('muted')}">${t('otp.sub')} <b>${esc(mfa.destination)}</b>.</p></div>
    <form id="${ids.form}" class="${cx('stack')}" novalidate><div class="${cx('otp')}" role="group" aria-label="6-digit code">${[1, 2, 3, 4, 5, 6].map((i) => `<input inputmode="numeric" maxlength="1" aria-label="Digit ${i} of 6" autocomplete="${i === 1 ? 'one-time-code' : 'off'}">`).join('')}</div>
      <div id="${ids.err}" class="${cx('err')}" role="alert"></div>
      <button class="${cx('btn primary')}" id="${ids.submit}" type="submit">${t('otp.verify')}</button>
      <div class="${cx('row')}"><button type="button" class="${cx('btn sm')}" id="${ids.resend}">${t('otp.resend')}</button><span class="${cx('muted small')}" id="${ids.timer}"></span><a href="#/login" class="${cx('small')}">Use a different account</a></div></form>`);
  const totp = mfa.channel === 'totp'; // Section 7: authenticator-app (TOTP) sign-in for doctor.totp@parimipractice.test
  if (totp) { el.querySelector('form')!.insertAdjacentHTML('beforeend', `<p class="${cx('muted small')}" data-testid="totp-hint">Use the 6-digit code from your authenticator app (it changes every 30 seconds). Training account: the TOTP secret is published in the app README (never do this with a real account).</p>`); }
  const inbox = document.createElement('aside'); inbox.className = cx('inbox'); inbox.setAttribute('aria-label', t('otp.inbox')); inbox.dataset.overlay = '1'; if (totp) inbox.hidden = true;
  inbox.innerHTML = `<header>✉ ${t('otp.inbox')} <span class="${cx('muted small')}" style="font-weight:500">· ${esc(mfa.email)}</span><span class="${cx('live')}" style="margin-left:auto">Live</span></header><div id="${ids.mails}"><div class="${cx('mail')} ${cx('muted')}"><span class="${cx('spinner')}"></span> ${t('otp.waiting')}</div></div>`;
  document.body.appendChild(inbox);
  const boxes = [...el.querySelectorAll<HTMLInputElement>('.' + cx('otp').split(' ')[0] + ' input')];
  boxes.forEach((b, i) => {
    b.oninput = () => { b.value = b.value.replace(/\D/g, '').slice(-1); if (b.value && boxes[i + 1]) boxes[i + 1].focus(); if (boxes.every((x) => x.value)) ($(ids.form) as HTMLFormElement).requestSubmit(); };
    b.onkeydown = (e) => { if (e.key === 'Backspace' && !b.value && boxes[i - 1]) boxes[i - 1].focus(); };
    b.onpaste = (e) => { const s = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 6); if (s.length) { e.preventDefault(); s.split('').forEach((c, k) => boxes[k] && (boxes[k].value = c)); boxes[Math.min(5, s.length - 1)].focus(); if (s.length === 6) ($(ids.form) as HTMLFormElement).requestSubmit(); } };
  });
  boxes[0].focus();
  let expires = Date.now() + (mfa.expiresIn || 300) * 1000;
  if (totp) queueMicrotask(() => { const b = $(ids.resend) as HTMLButtonElement | null; if (b) b.hidden = true; });
  const tick = setInterval(() => { const s = Math.max(0, Math.round((expires - Date.now()) / 1000)); const tm = $(ids.timer); if (tm) tm.textContent = s ? `Code expires in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Code expired'; }, 1000);
  let seen = ''; let polling = true;
  const poll = async () => {
    while (polling) {
      try { const r = await api('GET', '/dev/mailbox?email=' + encodeURIComponent(mfa.email)); const box = $(ids.mails);
        const fresh = r.messages.filter((m: any) => Date.parse(m.receivedAt) >= Date.parse(mfa.issuedAt));
        if (box && fresh.length && fresh[0].id !== seen) { seen = fresh[0].id; box.innerHTML = fresh.slice(0, 3).map((m: any, i: number) => `<div class="${cx('mail')}" ${i ? 'style="opacity:.55"' : ''}><b>${esc(m.subject)}</b><span class="${cx('muted small')}">ParimiPractice Security · ${new Date(m.receivedAt).toLocaleTimeString()}</span><p style="margin:6px 0">${esc(m.body.replace(m.code, '••••••'))}</p>${i === 0 ? `<div class="${cx('code')}" data-testid="otp-code">${esc(m.code)}</div>` : ''}</div>`).join(''); }
      } catch { /* inbox is best-effort */ }
      await sleep(2000);
    }
  };
  if (!totp) poll();
  onLeave(() => { polling = false; clearInterval(tick); inbox.remove(); });
  // After a resend the button cools down for 30 s with a visible countdown (Section 6 Clock API).
  let cool = 0; const coolTick = setInterval(() => { const b = $(ids.resend) as HTMLButtonElement | null; if (!b || !cool) return; const s = Math.max(0, Math.ceil((cool - Date.now()) / 1000));
    const c = document.querySelector('[data-testid=resend-countdown]'); if (s > 0) { b.disabled = true; if (c) c.textContent = `You can resend in 0:${String(s).padStart(2, '0')}`; } else { b.disabled = false; cool = 0; if (c) c.textContent = ''; } }, 250);
  onLeave(() => clearInterval(coolTick));
  $(ids.timer).insertAdjacentHTML('afterend', `<span class="${cx('muted small')}" role="status" aria-label="Resend countdown" data-testid="resend-countdown"></span>`);
  $(ids.resend).onclick = async () => { try { const rr = await api('POST', '/auth/resend', { challengeId: mfa.challengeId }); mfa.issuedAt = rr.issuedAt; sessionStorage.setItem('parimipractice.mfa', JSON.stringify(mfa)); expires = Date.now() + 300000; cool = Date.now() + 30000; ($(ids.resend) as HTMLButtonElement).disabled = true; toast('A new code is on its way.'); } catch (x: any) { $(ids.err).textContent = x.message; } };
  $(ids.form).onsubmit = async (e) => {
    e.preventDefault(); const code = boxes.map((b) => b.value).join(''); const err = $(ids.err); err.textContent = '';
    if (code.length !== 6) { err.textContent = 'Enter all 6 digits.'; return; }
    const btn = $(ids.submit) as HTMLButtonElement; btn.disabled = true; btn.innerHTML = `<span class="${cx('spinner')}"></span> Verifying…`;
    try {
      const r = await api<{ token: string; user: User }>('POST', '/auth/verify', { challengeId: mfa.challengeId, code });
      session.set(r.token, r.user); sessionStorage.removeItem('parimipractice.mfa');
      const after = sessionStorage.getItem('parimipractice.after'); sessionStorage.removeItem('parimipractice.after');
      location.hash = after && after !== '#/login' ? after : homeFor(r.user.role);
      setTimeout(() => toast(`Welcome back, ${r.user.name.replace(/^Dr\.\s*/, 'Dr. ').split(',')[0]}`), 300);
    } catch (x: any) { err.textContent = x.message; btn.disabled = false; btn.textContent = t('otp.verify'); boxes.forEach((b) => (b.value = '')); boxes[0].focus(); }
  };
} });

addRoute({ path: '/signup', roles: 'public', title: 'Create your account', shell: false, render: (el) => {
  const ids = R('form', 'first', 'last', 'dob', 'sex', 'state', 'email', 'pw', 'meter', 'ins', 'terms', 'err', 'submit');
  authLayout(el, `<div><h1>Create your patient account</h1><p class="${cx('muted')}">Takes about a minute. Use invented details only.</p></div>
    <form id="${ids.form}" class="${cx('stack')}" novalidate>
      <div class="${cx('grid g2')}"><div class="${cx('field')}"><label for="${ids.first}">First name</label><input class="${cx('input')}" id="${ids.first}" required autocomplete="given-name"></div>
        <div class="${cx('field')}"><label for="${ids.last}">Last name</label><input class="${cx('input')}" id="${ids.last}" required autocomplete="family-name"></div></div>
      <div class="${cx('grid g2')}"><div class="${cx('field')}"><label for="${ids.dob}">Date of birth</label><input class="${cx('input')}" id="${ids.dob}" type="date" max="${new Date().toISOString().slice(0, 10)}" required></div>
        <div class="${cx('field')}"><label for="${ids.sex}">Sex assigned at birth</label><select class="${cx('select')}" id="${ids.sex}"><option value="F">Female</option><option value="M">Male</option><option value="X">Prefer not to say</option></select></div></div>
      <div class="${cx('grid g2')}"><div class="${cx('field')}"><label for="${ids.state}">State</label><select class="${cx('select')}" id="${ids.state}">${['CA', 'TX', 'NY', 'FL', 'IL', 'WA', 'AZ', 'CO', 'GA', 'MA', 'NC', 'OH'].map((s) => `<option>${s}</option>`).join('')}</select></div>
        <div class="${cx('field')}"><label for="${ids.ins}">Insurance plan</label><select class="${cx('select')}" id="${ids.ins}">${['Pioneer Health Plan', 'Northstar Mutual', 'Evergreen Care Plan', 'Keystone Benefits', 'Self-pay'].map((s) => `<option>${s}</option>`).join('')}</select></div></div>
      <div class="${cx('field')}"><label for="${ids.email}">Email</label><input class="${cx('input')}" id="${ids.email}" type="email" required autocomplete="email"></div>
      <div class="${cx('field')}"><label for="${ids.pw}">Password</label><input class="${cx('input')}" id="${ids.pw}" type="password" required autocomplete="new-password" aria-describedby="${ids.meter}"><span id="${ids.meter}" class="${cx('small muted')}">8+ characters, a number and a capital letter.</span></div>
      <label><input type="checkbox" id="${ids.terms}"> I agree to the (fictional) Terms of Use and Privacy Notice</label>
      <div id="${ids.err}" class="${cx('err')}" role="alert"></div>
      <button class="${cx('btn primary')}" id="${ids.submit}" type="submit">Create account</button><a href="#/login">Already have an account? Sign in</a></form>`);
  ($(ids.pw) as HTMLInputElement).oninput = (e) => { const v = (e.target as HTMLInputElement).value; const score = [v.length >= 8, /\d/.test(v), /[A-Z]/.test(v), /[^A-Za-z0-9]/.test(v)].filter(Boolean).length; $(ids.meter).textContent = `Strength: ${['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][score]}`; };
  $(ids.form).onsubmit = async (e) => {
    e.preventDefault(); const v = (k: keyof typeof ids) => ($(ids[k]) as HTMLInputElement).value.trim(); const err = $(ids.err); err.textContent = '';
    const payload = { firstName: v('first'), lastName: v('last'), dob: v('dob'), sex: v('sex'), state: v('state'), insurer: v('ins'), email: v('email'), password: ($(ids.pw) as HTMLInputElement).value, acceptTerms: ($(ids.terms) as HTMLInputElement).checked };
    const btn = $(ids.submit) as HTMLButtonElement; btn.disabled = true; btn.innerHTML = `<span class="${cx('spinner')}"></span> Creating…`;
    try { await api('POST', '/auth/signup', payload); const r = await api('POST', '/auth/login', { email: payload.email, password: payload.password }); sessionStorage.setItem('parimipractice.mfa', JSON.stringify({ ...r, email: payload.email.toLowerCase() })); toast('Account created. Check the test inbox for your code.'); location.hash = '#/verify'; }
    catch (x: any) { err.textContent = x.message; btn.disabled = false; btn.textContent = 'Create account'; }
  };
} });

export const CHALLENGES: [string, string, string, string][] = [
  ['Email OTP / MFA sign-in', 'Sign in → Verify (test inbox panel; GET /api/dev/mailbox)', 'Code arrives 1.5–4 s later in a separate "mailbox"; 6 split inputs auto-advance and auto-submit', 'request.get() the mailbox API in a fixture, then fill; save storageState once per role'],
  ['Roles and permissions (5 roles)', 'Patient · Doctor · Nurse · Front desk · Admin', 'Same URL renders differently per role; API returns 403 for some actions (nurse e-prescribe, front-desk labs)', 'One storageState per role, projects per role, test.describe.configure; assert 403 page and API status'],
  ['Random latency + skeleton loaders', 'Every data page (0.5–4 s delay), slots ≥ 1.5 s', 'Fixed sleeps are flaky; skeletons look like content', 'Web-first assertions (toBeVisible, toHaveCount), waitForResponse, never waitForTimeout'],
  ['Unstable ids and hashed classes', 'Whole app (ids and class names change every load)', 'Recorded CSS/XPath selectors break on the next run', 'getByRole / getByLabel / getByText / getByTestId; filter({ hasText }); toggle "Random IDs" off to compare'],
  ['Open shadow DOM', 'Find care (cx-provider-card, cx-select), Chart (cx-vitals, cx-allergy-list)', 'XPath and some tools cannot see inside shadow roots', 'Playwright CSS/role locators pierce open shadow roots by default'],
  ['Nested shadow roots', 'Settings (cx-preferences → cx-toggle), Chart (cx-med-list → cx-med-item)', 'Elements sit two shadow levels deep', 'Chain locators; getByRole("switch", { name }) still works'],
  ['CLOSED shadow root', 'e-Prescribe and Settings: cx-sign-pin (e-signature PIN)', 'No locator can reach the input inside', 'Focus the host (delegatesFocus) and use page.keyboard.type; assert via the app’s visible result'],
  ['Nested iframes', 'Billing → Pay now: checkout iframe → payment iframe', 'Two frame levels; payment loads late; messages between frames', 'page.frameLocator().frameLocator(); expect inside frames; test cards 4242…/4000…0002'],
  ['Virtual-scroll grid (1,200 rows)', 'Provider → Patient list', 'Only ~15 rows exist in the DOM at once; sorting and filtering re-render', 'Filter first, scroll the grid with mouse.wheel / locator.scrollIntoViewIfNeeded, assert aria-rowcount'],
  ['Infinite scroll', 'Patient → Find care (8 doctors per page)', 'More results load only when you scroll to the end', 'Scroll the sentinel into view and wait for the next response; assert count grows'],
  ['Flaky API: 500 and 429 (chaos)', 'Footer → Chaos mode + Chaos settings', 'Random failures; 429 shows a "Retrying in Ns" banner then retries', 'page.route() to force errors deterministically; test retry UI with the Clock API; expect.poll / toPass'],
  ['Live updates', 'Admin audit log (polling), notifications bell, waiting room status', 'Content changes while you assert', 'expect.poll, toHaveText with timeout, page.clock to control time'],
  ['Drag and drop', "Provider → Today's schedule (kanban)", 'HTML5 DnD; front desk is only allowed some moves (server reverts)', 'locator.dragTo(); assert column counts and the API PATCH'],
  ['Custom date picker', 'Booking + reschedule drawers', 'Not a native input; weekends and past days disabled', 'getByRole("button", { name: "Monday, November 2, 2026" }); assert disabled days'],
  ['File upload (hidden input + drag-drop)', 'Patient → Insurance card', 'The <input type=file> is visually hidden behind a styled label', 'setInputFiles on the hidden input; filechooser event; validate type/size errors'],
  ['Downloads (CSV, PDF)', 'Patient list / Audit log Export CSV; Visit summary PDF', 'Blob downloads have no URL to fetch', "page.waitForEvent('download'), then read the file"],
  ['New tab / popup', 'Appointments → Visit summary (opens a new tab)', 'The test must switch to a new page', "context.waitForEvent('page') or page.waitForEvent('popup')"],
  ['Native dialogs', 'Cancel visit, Request refill, e-Prescribe, Sign out, role change', 'confirm() blocks the page until handled', "page.once('dialog', d => d.accept()) before the click"],
  ['Canvas charts', 'Test results; Admin overview', 'Data is drawn as pixels: no DOM to assert', 'Assert aria-label summary, API data via waitForResponse, toHaveScreenshot for visuals'],
  ['i18n EN / ES', 'Top bar language switch', 'Text locators break when language changes', 'Locale projects; role + test-id locators; assert html[lang]'],
  ['A/B banner + feature flags', 'Patient home banner; Admin → Feature flags', 'Variant differs per user and can change at runtime', 'Route-mock GET /api/flags, or set the flag via API in a fixture'],
  ['Allergy conflict business rule', 'e-Prescribe Amoxicillin for a Penicillin-allergic patient (Maya Thompson)', 'API answers 409 and needs an explicit override', 'API + UI hybrid test; assert the alert, then the override path'],
];

addRoute({ path: '/challenges', roles: 'public', title: 'nav.challenges', nav: { section: 'nav.sec.training', icon: 'map' }, render: (el) => {
  el.innerHTML = `<div class="${cx('stack')}"><div><h1>Challenge map</h1><p class="${cx('muted')}">Every real-world Playwright problem built into ParimiPractice, where to find it, and the technique that handles it. Demo sign-ins are on the <a href="#/login">sign-in page</a>.</p></div>
    <div class="${cx('card tablewrap')}"><table class="${cx('table cmap')}"><caption class="${cx('muted small')}" style="text-align:left;padding:10px 14px">${CHALLENGES.length} challenges</caption><thead><tr><th>#</th><th>Challenge</th><th>Where in ParimiPractice</th><th>Why testers struggle</th><th>Playwright technique</th></tr></thead>
    <tbody>${CHALLENGES.map((c, i) => `<tr><td>${i + 1}</td><td><b>${esc(c[0])}</b></td><td>${esc(c[1])}</td><td>${esc(c[2])}</td><td>${esc(c[3])}</td></tr>`).join('')}</tbody></table></div>
    <div class="${cx('card pad')}"><h2>Switches for deterministic runs</h2><p class="${cx('muted')}">Add to any URL: <code>?latency=off</code> (no random delay), <code>?chaos=on</code> / <code>?chaos=off</code>, <code>?ids=stable</code> (no random ids or classes). The API also reads the request headers <code>x-parimipractice-chaos</code>, <code>x-parimipractice-latency</code>, <code>x-parimipractice-error-rate</code> and <code>x-parimipractice-429-rate</code>.</p></div></div>`;
} });
