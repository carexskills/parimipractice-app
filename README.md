# ParimiPractice — fictional US care-network platform (Playwright training app)

> **ParimiPractice is a fictional training application. Not a real medical service.** Every person, clinic, insurer and record in it is invented. No PHI.

Live training copy: **https://parimipractice.sites.tab.bot** · Challenge map: https://parimipractice.sites.tab.bot/#/challenges

ParimiPractice is a production-style web platform for a network of primary-care clinics, urgent cares and network hospitals across 12 US states. It has three portals on one sign-in, a real REST API with JWT auth and roles, and a seeded SQL database. It is deliberately full of the things that make real-world UI automation hard: email OTP, roles, random latency, unstable ids, open and closed shadow DOM, nested iframes, a 1,200-row virtual grid, infinite scroll, flaky APIs (500/429), live updates, drag and drop, custom date pickers, uploads, downloads, new tabs, native dialogs, canvas charts, i18n and A/B flags.

## Demo accounts (fictional)

| Role | Email | Password | Lands on |
|---|---|---|---|
| Silver patient (Sam Rivera) | silver@parimipractice.test | Silver@123 | Patient home |
| Patient | patient@parimipractice.test | Patient@123 | Patient home |
| Doctor | doctor@parimipractice.test | Doctor@123 | Today's schedule |
| Nurse | nurse@parimipractice.test | Nurse@123 | Today's schedule (cannot e-prescribe) |
| Front desk | frontdesk@parimipractice.test | Desk@123 | Schedule (check-in only; demographics-only charts) |
| Admin / ops | admin@parimipractice.test | Admin@123 | Operations overview |
| Locked (negative test) | locked@parimipractice.test | Locked@123 | 423 "account locked" |

Every sign-in sends a 6-digit code to the **test inbox** (panel on the verify screen, or `GET /api/dev/mailbox?email=…`). Demo records reset daily at 00:00 UTC; admins can reset them any time (Operations overview → *Reset demo data*, or `POST /api/admin/reset-demo`).

## Portals

**Patient:** sign up, sign in with email OTP, find a doctor or location (search, specialty, state, video-only; infinite scroll), book with a custom date picker and slow-loading slots, reschedule, cancel (confirm dialog), virtual-visit waiting room with live status, secure messaging with a delayed care-team reply, lab results on a canvas chart (+ CSV), prescriptions and refills, insurance-card upload (hidden file input + drag-drop), bills paid through a **checkout iframe that contains a payment iframe**, after-visit summary that opens in a **new tab** with PDF and CSV download, notification preferences (nested shadow DOM).

**Provider (doctor, nurse, front desk):** today's schedule as a drag-and-drop kanban (Booked → Checked in → In room → Done; server enforces what each role may do), a 1,200-patient virtual-scroll grid with sort, filters and CSV export, patient chart with vitals / allergies / medications as shadow-DOM web components, clinical notes, e-prescribe (combobox, closed-shadow e-signature PIN, confirm dialog, 409 penicillin-allergy rule with override), lab orders and referrals to network hospitals.

**Admin / operations:** KPIs that change every refresh, visits chart (canvas), live audit feed, locations and providers management, users and roles (role change with confirm, lock/unlock), audit log with filter + CSV, feature flags with rollout % and an A/B banner variant.

**Everywhere:** EN/ES switch, random ids and hashed class names on each load, a footer **Chaos mode** switch and settings (500 rate, 429 rate, latency on/off, random ids on/off), 15-minute idle sign-out, and the fictional-use disclaimer.

## Architecture

```
Browser SPA (TypeScript, no framework)  ──fetch /api/*──▶  Cloudflare Worker (TypeScript REST API)  ──▶  D1 (SQLite) database
  web/src/*  → dist/site/assets/app.js                     api/src/*  → dist/site/_worker.js             schema + seed on first request
  web/public/frames/* (checkout, payment, summary)          JWT HS256 (WebCrypto), PBKDF2 passwords        demo records reset daily
```

* `api/src/index.ts` router + all endpoints · `auth.ts` JWT, PBKDF2, role checks · `db.ts` schema, migrations, seed, demo reset · `seed.ts` deterministic fictional data · `http.ts` JSON helpers + chaos/latency gate.
* `web/src/app.ts` shell, router, notifications, chaos panel · `core.ts` API client (chaos headers, 429 auto-retry with Retry-After), hashed classes, random ids, date picker, canvas chart · `components.ts` web components · `pages/*` portals.
* Responses carry `x-request-id` and `server-timing`; errors are structured JSON (`{ error, message }`); failures log one JSON line.

### API at a glance

`POST /api/auth/login → {challengeId}` · `POST /api/auth/verify → {token,user}` · `POST /api/auth/resend` · `POST /api/auth/signup` · `GET /api/auth/me` · `GET /api/dev/mailbox?email=`
`GET /api/providers?q&specialty&state&virtual&page&size` · `GET /api/providers/:id/slots?date=` · `GET|POST /api/appointments` · `PATCH /api/appointments/:id` · `GET /api/schedule?date=`
`POST /api/visits/:id/join` · `GET /api/visits/:id/status` · `GET|POST /api/messages` · `GET /api/labs` · `GET|POST /api/prescriptions` · `POST /api/prescriptions/:id/refill`
`GET|POST /api/insurance-cards` · `GET /api/bills` · `POST /api/bills/:id/pay` · `GET /api/visit-summaries/:id` · `GET /api/patients` · `GET /api/patients/:id` · `GET|POST /api/patients/:id/notes`
`GET|POST /api/lab-orders` · `GET|POST /api/referrals` · `GET /api/formulary` · `GET /api/admin/kpis` · `GET /api/admin/visits-series` · `POST /api/admin/reset-demo`
`GET|POST /api/clinics` · `PATCH /api/clinics/:id` · `GET|POST /api/providers` · `PATCH /api/providers/:id` · `GET /api/users` · `PATCH /api/users/:id` · `GET /api/audit?since&live` · `GET /api/flags` · `PATCH /api/flags/:key` · `GET /api/health`

Chaos and latency are controlled per request: headers `x-parimipractice-chaos: on|off`, `x-parimipractice-latency: on|off`, `x-parimipractice-error-rate: 0–90`, `x-parimipractice-429-rate: 0–90` (sign-in endpoints are never broken). UI URL switches: `?latency=off`, `?chaos=on|off`, `?ids=stable`.

## UI hazard switches (opt-in, all OFF by default)

Added for the course's timing lectures. Nothing below changes the app unless you switch it on, so existing tests are unaffected. URL switches apply to that page load; the Chaos-panel controls (footer → **Chaos settings**) are stored in `localStorage["parimipractice.chaos"]` (keys `anim`, `banner`, `campaign`).

| Hazard | URL switch | Chaos panel control | What you get (role · accessible name) |
|---|---|---|---|
| Privacy notice | `?banner=on` | checkbox **Privacy notice banner** | `region` **Privacy notice** pinned over the bottom of every page (covers the footer) with buttons **Accept** and **Manage** (Manage expands **Privacy preferences** + **Save preferences**). Choice stored in `localStorage["parimipractice.privacy"]`; remove that key to see it again. |
| Flu-shot campaign | `?campaign=on` | checkbox **Random campaign pop-up** | On patient pages, 1–4 s (random) after landing, at most once per page load: `dialog` **Flu shots are here** (slide/fade in) with buttons **Not now** and **Find a flu shot**. Its backdrop covers the page, so clicks underneath fail with "element intercepts pointer events". Escape also closes it. |
| Animation speed | `?anim=normal\|slow\|off` | select **Animation speed** (Normal / Slow / Off) | Scales every CSS animation and transition: Slow = 3×, Off = none. Toasts fade out, drawers and dialogs slide out (an inert, aria-hidden frame animates; the real dialog is removed at once). `prefers-reduced-motion: reduce` (Playwright `reducedMotion: 'reduce'`) also turns animations off. `<html data-anim="…">` shows the active mode. |

## Live features (Section 3: streaming, WebSockets, flags, big tables)

| Feature | Where | Accessible names / switches | API |
|---|---|---|---|
| Visit assistant (Server-Sent Events) | After-visit summary tab (Appointments → Past → *After-visit summary ↗*) | `region` **Ask the visit assistant** (heading) · group **Suggested questions** (buttons *What medicines should I take?*, *When are my next labs?*, *When is my follow-up visit?*) · textbox **Your question** · button **Ask** / **Stop** · `status` goes Ready → Thinking… → Answering… → **Done** · `region` **Assistant answer** fills chunk by chunk over ~3–6 s. Summary-tab URL switches: `&streamMs=<ms>` pins the stream length, `&streamFail=1` cuts the stream halfway, `&latency=off`. | `GET /api/assistant/stream?visit=<id>&q=<text>&access_token=<JWT>` → `text/event-stream` with events `start`, `token` ({index,text}), `done` ({text}) or `failed`. Query `ms=` pins the length, `fail=1` interrupts, `latency=on\|off` / `chaos=on\|off` as usual. (EventSource cannot send headers, so this route also accepts the token as `access_token`.) |
| Lab-result skeleton | Patient → Lab results | While loading: element with `aria-busy="true"`, label **Loading lab results** (`data-testid="lab-skeleton"`), then the chart. Chaos latency makes it last 0.5–4 s. | `GET /api/labs` |
| Slow eligibility check | Patient → Insurance | button **Check eligibility** → `status` **Eligibility result** shows a spinner and *Checking eligibility…*, then **Eligible · Active coverage** after 2–5 s (plus chaos latency unless `?latency=off`). Hash switch `#/patient/insurance?eligibilityMs=<ms>` pins the delay. | `POST /api/insurance/eligibility[?ms=<0-10000>]` |
| Live waiting room (WebSocket) | Provider nav → **Waiting room** (`#/provider/waiting-room`) | `status` **Patients waiting** (badge count) · `status` **Connection status** (Connecting… / Live / Reconnecting…) · `alert` **Reconnecting…** banner while the socket is down (the table then polls every 5 s and the client keeps retrying the socket with 1–8 s back-off) · list **Waiting room queue** · `log` **Live events**. `?queue=demo` (or `#/provider/waiting-room?demo=on`) adds a fictional walk-in every ~9 s. | `wss://<host>/ws/queue?token=<staff JWT>[&demo=on][&providerId=PR001]`. Server → client JSON: `{"type":"snapshot","statuses":{id:status},"waiting":n}`, `{"type":"patient_checked_in","appointmentId","patientName","mrn","walkIn?"}`, `{"type":"status_changed","appointmentId","status"}`, `{"type":"patient_left","appointmentId"}` (client-side, for mocks), `{"type":"ping"}`. Client may send `{"type":"ping"}` → `{"type":"pong"}`. Sessions end after 10 min (`bye`, close 1012) and the client reconnects. Works with `page.routeWebSocket(/\/ws\/queue/, …)`. |
| Re-sorting schedule table | Same page | `table` **Today's schedule**: checked in (by arrival) → in room → booked (by time) → done. Every render gives each `<tr>` a new random `id`. Booked rows have a **Check in** button. | `GET /api/schedule`, `PATCH /api/appointments/:id {status}` |
| Feature flag `booking_v2` | Patient → Find care → **Book** | **Off by default** (the original dialog **Book with …**). On: Book opens a one-page form at `#/patient/book/<providerId>` with heading **Book with …**, form **Book a visit**, native date input **Date**, group **Available times**, textbox **Reason for visit**, button **Confirm booking**, link **Back to search**. Pin per test with cookie `pp_flags=booking_v2:on\|off`, or URL `?flags=booking_v2:on\|off` (search or hash query). `booking_v2:random` = 50/50 per browser session (remembered in sessionStorage). `<html data-booking-v2="on\|off">` shows the variant. | `GET /api/flags` returns `evaluated.booking_v2` from the same cookie or header `x-parimipractice-flags: booking_v2=on`. `GET /api/providers/:id`. |
| 10,000-patient directory | Admin nav → **Patient directory** (`#/admin/directory`) | `grid` **Patient directory** (`aria-rowcount` = rows + header), searchbox **Search directory**, select **State**, sortable column headers; only visible rows are in the DOM (`data-testid="directory-scroller"`). MRNs `PP-000001` … `PP-010000` (e.g. **PP-009876**). This directory is separate from the provider *Patients* grid (1,200 seeded patients, MRNs `PP-100001` … `PP-101200`). | `GET /api/directory?offset&limit(≤10000)&q&state&sort&dir` → `{total:10000, matched, items}` (generated deterministically) |
| Audit history (infinite scroll) | Admin → Audit log → **Audit history** (`#/admin/audit/history`) | `feed` **Audit history** of `article` rows (`data-testid="history-row"`), 50 per page, loads more when you scroll to the end; `aria-busy` while loading; "Loaded N of 5,000". | `GET /api/audit/history?before=<n>&limit=<≤200>` → `{total:5000, items, nextBefore}` |

### Role matrix (server-enforced)

| Action | Patient | Doctor | Nurse | Front desk | Admin |
|---|---|---|---|---|---|
| Book / cancel own visits | ✓ | | | book for patient | book |
| Move schedule cards | | ✓ | ✓ | check-in / cancel only | ✓ |
| View clinical chart, labs, Rx | own | ✓ | ✓ | demographics only | ✓ |
| Notes | | ✓ | ✓ | | read |
| e-Prescribe, lab orders, referrals | | ✓ | | | |
| Locations, providers, users, flags, reset | | | | | ✓ |


## Section 4 features: shadow DOM, iframes, canvas, drag and drop, time zones

All additive. Existing routes, labels and API fields are unchanged. The only visible change on existing pages: the booking slot note now names the clinic's time zone, the billing card hint mentions the 3-D Secure test card, the provider chart Overview tab gains a **Blood pressure** card, and a virtual visit shows a **Telehealth room** frame after *Start video visit*.

| Feature | Where | Accessible names / switches | API |
|---|---|---|---|
| Design system (open shadow roots) | Training nav → **Design system** (`#/design-system`, any signed-in role) | `<cx-button>` renders a real button in an open shadow root: **Save draft**, **Preview**, **Delete draft**, **Archived** (disabled). `<cx-dialog>`: button **Discard changes** opens `dialog` **Discard unsaved changes?** with buttons **Keep editing** (focused) / **Discard**. Escape = cancel. `<cx-select>` combobox **Clinic state** (ArrowDown / Enter / Escape). `status` **Last action** (`data-testid="ds-last-action"`) reports *Draft saved*, *Changes discarded*, *Kept editing*, *Clinic state: Arizona* … | – |
| E-consent signature (CLOSED shadow root) | Patient nav → **Consent forms** (`#/patient/consent`) | Heading **Telehealth consent**. `<cx-consent-signature>` = `group` **Signature (secure widget)**; its inside is unreachable to locators. Keyboard path: focus the group (it delegates focus), type the full name, Tab, Space, Tab, Enter. `status` **Consent status** (`data-testid="consent-status"`): *Not signed* → *Signed by Quinn Engineer on Nov 1, 2026 · PP-CON-…*. Button **Withdraw consent** resets it (state kept in `localStorage` `parimipractice.consent.<userId>`). **Test-build switch:** `?shadow=open` (or `localStorage parimipractice.shadow = "open"`) attaches the closed widgets (this one and `cx-sign-pin`) with OPEN roots, so `textbox` **Full name**, `checkbox` **I agree to the terms above** and button **Sign** become reachable. | `POST /api/consents` `{form, signature}` → `201 {id: "PP-CON-…", form, signature, signedAt}` (patients only; 422 `signature_required` without first + last name). |
| 3-D Secure in a nested iframe | Patient → Billing → **Pay** → iframe **Checkout** → iframe **Card payment** | Test card **4000 0000 0000 3220** (any future expiry, any CVC) → *Authorize card* opens a third iframe titled **3-D Secure challenge** inside the payment frame: heading **Confirm your payment**, buttons **Complete authentication** / **Fail authentication**. Pass → checkout `status` *✓ Card ending 3220 authorized*. Fail → payment `status` *3-D Secure authentication failed. Your card was not charged.* and checkout *Card declined. Try another card.* Existing cards unchanged (4242… succeeds, 4000…0002 declines). | Frames talk by `postMessage` (`parimipractice:3ds-result`, `parimipractice:frame-height`). Page: `/frames/3ds.html`. |
| Telehealth room (embedded frame) | Patient → virtual visit (`#/patient/visit/<id>`) → **Start video visit** | iframe titled **Telehealth room** (`data-testid="telehealth-frame"`): heading **Telehealth room**, buttons **Mute microphone** / **Turn camera off** (toggle `aria-pressed`), `log` **Visit chat**, textbox **Message <provider>**, button **Send** (the provider replies after ~1 s). The existing call timer and buttons are unchanged. | Page: `/frames/telehealth.html?visit=&provider=` |
| Blood-pressure chart (canvas + data layer) | Patient nav → **Vitals** (`#/patient/vitals`); provider chart → Overview tab | Card **Blood pressure**: `<canvas data-testid="vitals-chart" role="img">` with `aria-label` *Systolic: latest 125 mmHg; Diastolic: latest 72 mmHg*; `data-points` attribute = JSON array `[{label:"11-01", Systolic:125, Diastolic:72}, …]` (12 points). Hovering shows a DOM `role="tooltip"` (*11-01 · Systolic: 125 mmHg · Diastolic: 72 mmHg*). `table` **Blood pressure readings**. The existing lab chart (A1C etc.) gets the same tooltip + `data-points`. | `GET /api/vitals/history[?patientId=]` → `{patientId, unit:"mmHg", items:[{date, systolic, diastolic, pulse}]}` (staff need `patientId`; front desk 403). The latest reading matches the chart's current vitals. |
| Day planner (drag and drop) | Clinical nav → **Day planner** (`#/provider/planner[?date=YYYY-MM-DD]`) | `list` **Day planner** with 18 `listitem`s named by time (*8:00 AM* … *4:30 PM*, `data-slot="YYYY-MM-DDTHH:MM:00"`), laid out as two columns so the whole day fits a 1280×720 viewport. Cards: `article` named *Patient · 9:00 AM · Reason* (`data-testid="planner-card"`, `data-appointment-id`). **Pointer-event drag** (default): press, move > 5 px, drop on a slot. **HTML5 drag** variant: `#/provider/planner?dnd=html5` (badge `data-testid="planner-mode"` says which). **Keyboard:** focus a card, Alt+↑ / Alt+↓ moves it 30 min. **Hover menu:** button **More actions for <patient>** appears only on hover or focus → `menu` with `menuitem` **Move 30 minutes earlier**, **Move 30 minutes later**, **Copy appointment ID** (clipboard). `status` **Planner status** (`data-testid="planner-status"`): *Moved Andre Bennett to 8:00 AM. Patient notified.*; a taken slot or a server 409 reverts the card. Date input **Day**. | `PATCH /api/appointments/:id {start, notify:true}` saves the time and, for staff, posts a message to the patient (*Your appointment AP-… has moved from Mon, Nov 9 at 8:30 AM to Mon, Nov 9 at 8:00 AM…*, sender = the staff user). `GET /api/schedule?date=`. |
| Clinic time zones on slots | Booking dialog / booking_v2 page | The note under **Available times** now reads *Times shown in clinic time: Central Time (America/Chicago).* for a Texas or Illinois clinic (`data-testid="slot-timezone"`); the group has `data-timezone`, each slot button has `data-start-iso` with the clinic's UTC offset. Slot labels are still clinic wall-clock times (8:00 AM–4:30 PM). | `GET /api/providers/:id/slots` adds `clinicTimezone`, `timezoneLabel` and per-slot `startIso` (`2026-11-04T08:00:00-06:00`). The old `timezone` field is unchanged. |


## Section 5 features: new tabs and popups, dialogs and permissions, uploads, downloads

Additive. The site's `Permissions-Policy` header now allows `camera`, `microphone`, `geolocation` and `clipboard-write` for the site itself (it blocked them before). Nothing else on existing pages moves.

| Feature | Where | Accessible names / switches | API |
|---|---|---|---|
| OAuth-style popup | Patient → Medications | Section **Pharmacy connection**: button **Connect pharmacy** opens a popup window (`window.open`, name `pp-oauth`) at `/frames/oauth.html`: heading **Sign in to RxLink**, fields **RxLink email**, **RxLink password**, buttons **Allow access** / **Cancel** (any email + password work). The popup posts the result back and closes itself. `status` **Pharmacy connection status**: *Not connected* → *Waiting for RxLink sign-in…* → *Connected as quinn@rxlink.test*, or *Connection cancelled.* / *Sign-in window closed. Not connected.* Button **Disconnect pharmacy** resets (state in `localStorage parimipractice.pharmacy.<userId>`). | `postMessage {type:'parimipractice:oauth-result', state, ok, code, account}` |
| Telehealth popup window | Virtual visit (`#/patient/visit/<id>`) | Button **Join in a new window** (enabled with *Start video visit* when the provider is ready) opens popup `pp-telehealth-<id>` → `/frames/telehealth.html?visit=&provider=&popup=1`, title *ParimiPractice telehealth room*, heading **Telehealth room**. | – |
| Diagnosis code on the visit list | Patient → Appointments → Past | Each done visit shows `Dx Z00.00` (`data-testid="dx-code"`) under its status; the same code is in the after-visit summary tab. | `GET /api/visit-summaries/:id` (diagnoses) |
| Unsaved-changes dialogs | Patient nav → **Pre-visit intake** (`#/patient/intake`) | Form **Pre-visit intake**: **Reason for visit**, symptom checkboxes, **Pain level (0–10)**, **Medications you take**, group **Do you smoke?**, button **Save intake**, link **Cancel**. `status` **Intake status** (`data-testid="intake-status"`): *No changes yet* → *Unsaved changes* → *Intake saved · PP-INT-…*. With unsaved answers: reload/close fires a native **beforeunload** dialog; an in-app link fires `confirm("You have unsaved intake answers. Leave this page and lose them?")` and Dismiss keeps you on the page. | `POST /api/intake {reason, symptoms[], pain, meds, smoke}` → `201 {id:"PP-INT-…"}` |
| Camera + microphone permission | Same page, card **Video visit device check** | Button **Test camera and microphone** → `getUserMedia`. `status` **Device check** (`data-testid="device-check"`): *Camera and microphone are working (fake_device_0; Fake Default Audio Input).* / *Camera or microphone permission was denied…* / *No camera or microphone was found.* Headless Chromium has no devices: launch with `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream` (or grant `camera`, `microphone` and use the fake-device flag). | – |
| Geolocation | Patient → Find care | Button **Use my location** → `navigator.geolocation`. `status` **Nearest clinic**: *Nearest clinic: ParimiPractice Summit Ridge Medical Center · Austin, TX · 0.3 mi* + two more. Denied → *Location permission was denied. Search by city instead.* (Austin is 30.2711, -97.7437; Chicago 41.8781, -87.6298.) | `GET /api/clinics/nearest?lat=&lng=[&limit=]` → `{items:[{id,name,city,state,distanceMiles}]}` |
| Clipboard | Patient → Insurance | Button **Copy member ID** → clipboard `M48213377`; `status` **Clipboard status** *Copied M48213377* (or a blocked message). Grant `clipboard-read`/`clipboard-write` to read it back in a test. | – |
| Multi-file upload | Account nav → **Documents** (`#/patient/documents`) | Card **Add documents**: `region` **Drop files here** (`data-testid="documents-dropzone"`, drag-and-drop works), file input **Upload documents** (`multiple`, PDF/JPG/PNG, 5 MB each). Each file gets `listitem` named by file name in `list` **Upload queue** with a `progressbar` **Uploading <file>** and a `status` (*37%* … *Uploaded*). Wrong type → `alert` *“notes.txt” is not a supported file type. Use PDF, JPG or PNG.*; too big → *“x.pdf” is 6.2 MB. The limit is 5 MB.* `table` **Your documents** with buttons **Remove <file>**. | `POST /api/documents` (raw body; `content-type` = file type, `x-filename` = URI-encoded name) → `201 {id:"PP-DOC-…", name, size, mime, sha256}`; 415 / 413 / 422 errors. `GET /api/documents`, `DELETE /api/documents/:id`. |
| Visit summary PDF | After-visit summary tab → **Download PDF** | The PDF now carries the line `Appointment ID: AP-…` (filename `parimipractice-visit-summary-<id>.pdf`). | – |
| Claims CSV | Ops nav → **Claims** (`#/admin/claims`, admin) | Select **Claim status** (All/Paid/Pending/Denied), `region` **Claim totals** (`data-testid` `claims-count`, `claims-billed`, `claims-paid`, `claims-patient`), `table` **Claims** (120 fictional claims PP-CLM-00001…), button **Export CSV** → `parimipractice-claims-<status>-<date>.csv` with columns `claim_id, service_date, patient_mrn, payer, cpt, description, status, billed_usd, paid_usd, patient_usd` and a final `TOTAL` row equal to the API totals. | `GET /api/admin/claims[?status=Paid]` → `{items, totals:{count, billedCents, paidCents, patientCents}}` |


## Section 6 features: clock-driven UI (Playwright Clock API) and slow APIs

Every timer below reads `Date.now()` / `setTimeout` / `setInterval` in the page, so `page.clock.install()`, `fastForward()`, `setFixedTime()` control it.

| Feature | Where | Accessible names / switches | API |
|---|---|---|---|
| Idle sign-out warning | Every signed-in page | After 13 min without click/keydown/mousemove/scroll: `alertdialog` **Are you still there?**, countdown `data-testid="idle-countdown"` (*2:00* → *0:00*), buttons **Stay signed in** / **Sign out now**. While it is open, only **Stay signed in** keeps the session (mouse movement does not). At 15 min: signed out, back to Sign in, toast *You were signed out after 15 minutes of inactivity.* Switch `?idleMinutes=N` (search or hash) shortens the total for demos; the warning shows 2 min before the end (or halfway for N < 4). | – |
| OTP resend cooldown | Verify page (`#/verify`) | **Resend code** stays enabled on arrival. After a resend it is disabled for 30 s and `status` **Resend countdown** (`data-testid="resend-countdown"`) reads *You can resend in 0:30* … *0:01*, then clears and the button is enabled again. The existing *Code expires in 4:59* timer is unchanged. | `POST /api/auth/resend` |
| Visit reminder | Patient → Home, card *Your next visit* | From 60 min before the next visit: `status` **Visit reminder** (`data-testid="visit-reminder"`) *Reminder: your video visit with Isabella Park starts in 10 minutes.* (+ link **Join now** for video visits), refreshed every 15 s; from the start time to +15 min: *Your video visit with Isabella Park is starting now.* Hidden otherwise. | `GET /api/appointments` |
| Midnight slot release (opt-in) | Booking dialog and booking_v2 page | Switch `?slotRelease=midnight` (search or hash, or `localStorage parimipractice.slotRelease = "midnight"`). A day's times open at **00:00 clinic time, 14 days before** the visit day. Before that, every slot button is disabled and `status` **Slot release** (`data-testid="slot-release"`) reads *Times for Mon, Nov 23 open at 12:00 AM Central Time on Mon, Nov 9 (in 2 h 5 min).*; checked every second, so `page.clock.fastForward()` past midnight clinic time enables the slots. Off by default (all dates bookable as before). | `GET /api/providers/:id/slots` (`clinicTimezone`) |
| "Still checking" eligibility | Patient → Insurance → **Check eligibility** | `status` **Eligibility result**: *Checking eligibility…* → after 3 s still waiting: *Still checking with your insurer…* → *Eligible · Active coverage*. Use `#/patient/insurance?eligibilityMs=6000` or `page.route` to slow it. | `POST /api/insurance/eligibility[?ms=]` |

## Section 7 features: auth, roles and state

Two **new** demo accounts (the six existing ones are unchanged) and three opt-in session modes. Default behaviour (email OTP, token in `localStorage`) is exactly as before.

| Account (fictional) | Email | Password | Second factor | Lands on |
|---|---|---|---|---|
| Auditor (read-only compliance) | auditor@parimipractice.test | Auditor@123 | email OTP (test inbox) | **Access log** (`#/audit/access-log`) |
| Doctor with an authenticator app | doctor.totp@parimipractice.test | Doctor@123 | **TOTP**: secret `PARIMIPRACTICETOTPDEMO22` (base32, SHA-1, 6 digits, 30 s; training only) | Today's schedule (same provider PR001 as the main doctor) |

| Feature | Where | Accessible names / switches | API |
|---|---|---|---|
| TOTP sign-in | `#/verify` for doctor.totp | Login answers `channel: "totp"`; no email is sent, the test inbox panel is hidden and **Resend code** is hidden; hint `data-testid="totp-hint"`. Generate the code with otplib: `authenticator.generate('PARIMIPRACTICETOTPDEMO22')`. The current 30-s step and one step either side are accepted. 5 wrong codes → 429 *Too many wrong codes. Request a new code.* (same lockout as email OTP). | `POST /api/auth/login` → `{channel:"totp", destination:"your authenticator app"}`; `POST /api/auth/verify`; `POST /api/auth/resend` → 409 `totp_no_resend` |
| Auditor role | `#/audit/access-log` (nav **Access log**, also visible to admin) | `table` **Access log** (rows `data-testid="access-row"`), `searchbox` **Filter access log**, button **Export CSV**, `status` **Access log count**. Opening `#/provider/chart/PT00001` shows heading **403 · Access denied**. | `GET /api/audit` (admin + auditor); `GET /api/patients/:id/notes` → 403 for auditor (and logged as `access.denied`) |
| Lab orders for the patient (two roles in one test) | Patient nav **Lab orders** (`#/patient/lab-orders`) | `table` **Lab orders**, rows `data-testid="lab-order-row"` with `data-order-id="LO-…"`, `status` **Lab orders status** (*1 lab order* / *No lab orders yet*); refreshes every 5 s, so an order the doctor places appears without a reload. | `POST /api/lab-orders` (doctor) → `GET /api/lab-orders` (patient: own orders, no `patientId` needed) |
| Cookie session (opt-in) | Any page | `?session=cookie` before signing in (remembered in `localStorage["parimipractice.sessionMode"]`; `?session=local` switches back). Verify sets **HttpOnly** cookie `pp_session` (Secure, SameSite=Lax, 8 h); no token in localStorage (only the user profile). `?sessionTtl=60` (seconds) shortens the cookie. When the cookie is gone or expired, the next API call shows `alertdialog` **Session expired** with button **Sign in again**. | `POST /api/auth/verify` with header `x-parimipractice-session: cookie` [+ `x-parimipractice-session-ttl: 60`] → `Set-Cookie: pp_session=…`; the API accepts the cookie when there is no `Authorization` header; `POST /api/auth/logout` clears it |
| IndexedDB session (opt-in) | Any page | `?session=indexeddb` before signing in: token + user are stored in IndexedDB database `parimipractice`, store `session`, key `auth` (nothing in localStorage). Use `context.storageState({ indexedDB: true })` to save and reuse it. | – |
| Test-data cleanup | Admin API | Create a clinic per worker, find it, delete it. Demo clinics (`CL0…`) are protected. Demo reset also removes API-created clinics. | `POST /api/clinics`, `GET /api/clinics?q=<name>`, `DELETE /api/clinics/:id` → `{deleted:true}` (404 unknown, 409 `demo_clinic` for CL0…) |

Checks: `BASE=https://parimipractice.sites.tab.bot node tests/e2e/s7.mjs` (9 checks).

## Section 8 features: API layer and clean console

| Feature | Where | Details | API |
|---|---|---|---|
| OpenAPI 3.1 document | public | Generated from the live route table (64 operations), with schemas for the main payloads (`LoginChallenge`, `Session`, `User`, `Clinic`, `Appointment`, `LabOrder`, `AuditEntry`, `Error`), bearer + `pp_session` cookie security. Use it to generate typed API clients (e.g. `openapi-typescript`) or for contract tests (Section 14). | `GET /api/openapi.json` |
| Clean console | every main page, every role | No `console.error` and no uncaught page errors on the main pages of patient, doctor, admin and auditor with chaos off, so an auto fixture that fails on console errors passes by default. Chaos mode (500s/429s) does log failed requests, by design. | – |
| One clinic per worker | Admin API | See Section 7 test-data cleanup (`POST /api/clinics` → `GET /api/clinics?q=` → `DELETE /api/clinics/:id`). | – |

Checks: `BASE=… node tests/e2e/s8.mjs` (5 checks).

## Section 9 features: accessibility, i18n and RTL

| Feature | Where | Accessible names / switches | Notes |
|---|---|---|---|
| Real axe violations (default) | every page | Out of the box an axe scan (WCAG 2 A/AA) finds 3 real issues: **color-contrast** (muted text `#6b7d90`, badges, provider avatars), **aria-required-children** on the `grid` **Patients** (`#/provider/patients`), **scrollable-region-focusable** on the admin live audit feed. Track them as known issues. | The site's CSP blocks `page.addScriptTag` inline scripts; `@axe-core/playwright` (which evaluates axe) works, or use `bypassCSP: true`. |
| "Fixed build" (opt-in) | every page | `?a11y=fixed` (saved in `localStorage["parimipractice.a11y"]`; `?a11y=default` undoes it): darker muted/badge/avatar colours, the grid body becomes a `rowgroup`, the feed gets `tabindex=0` + name **Live activity feed**. Scan → switch → re-run = 0 violations on patient, provider and admin pages. | Default rendering is unchanged. |
| Locale from the browser | every page | With no saved language choice, `locale: 'es-US'` (Playwright option) gives Spanish (`html lang=es`, dates like *5 nov 2026*), `locale: 'ar'` gives Arabic with `html dir="rtl"` (sidebar on the right, nav link **الرئيسية**). `en-*` and anything else stay English. URL switch `?lang=en|es|ar` (saved). The EN/ES buttons are unchanged. | Arabic is partial on purpose: untranslated strings fall back to English (text-expansion/mixing practice). Dates use `Intl` with `es-US` / `ar`. |

Checks: `AXE=…/axe.min.js BASE=… node tests/e2e/s9.mjs` (5 checks); `tests/e2e/axe-audit.mjs` prints every violation per page.

## Section 10 features: an intermittent real app bug for flaky-test triage

| Feature | Switch | What happens | API |
|---|---|---|---|
| Stale read ("lagging replica") | UI `?bug=stale-read` (saved in `localStorage["parimipractice.bug"]`, `?bug=off` clears); API header `x-parimipractice-bug: stale-read` | About 1 in 3 patient reads of the appointment list comes back **without the newest appointment** (read-after-write inconsistency). A test that books and then checks **Appointments** fails intermittently, retries "fix" it, and the trace shows the API response missing the row: a *real app bug*, not a timing problem in the test. Off by default. | `GET /api/appointments` (patient) |

Together with what already exists this gives one flake of each kind for the triage lesson: **timing** (random latency 0.5–4 s, `?latency=off` to remove), **data** (shared demo records; reset with `POST /api/admin/reset-demo`), **environment** (times are rendered in the browser's time zone; `timezoneId` changes them), **real app bug** (`stale-read` above) and chaos 500/429s.

Checks: `BASE=… node tests/e2e/s10.mjs` (3 checks).

## Section 11 features: Docker

`Dockerfile`, `wrangler.docker.toml` and `docker-compose.yml` run the same Worker + D1 code locally with `wrangler dev --local` (workerd + SQLite in the `pp-data` volume).

```bash
docker compose up --build -d parimipractice     # http://localhost:8787, healthy when GET /api/health answers 200
docker compose --profile tests run --rm tests    # mcr.microsoft.com/playwright:v1.63.0-noble runs your suite (SUITE_DIR, default ./) with BASE_URL=http://parimipractice:8787
```

The image is tagged `parimipractice:1.0.0` (pin it in your capstone); `GET /api/health` reports `version`. Environment: `JWT_SECRET`, `PARIMIPRACTICE_TOTP_SECRET` (rotates the Section 7 TOTP seed; the hosted copy keeps `PARIMIPRACTICETOTPDEMO22`). **Not run on the build host** (no Docker daemon there); the hosted copy is unaffected by these files. Client certificates (mTLS) are not possible on the hosted copy: the shared hosting cannot require them; use Playwright's own `clientCertificates` test server for that lesson.

## Run it yourself

```bash
npm install
npm run typecheck && npm run build && npm test     # static checks on dist/site
node tests/e2e/verify.mjs                           # 50-check browser run against BASE (default: the live copy)
npx wrangler d1 create parimipractice                        # optional self-hosting: put the id in wrangler.toml
cp .env.example .dev.vars && npm run dev            # local Worker + D1 at http://localhost:8787
```

`db/schema.sql` documents the schema (the API applies it on first request). `npm run seed:preview` prints the deterministic seed.

## Repo layout

```
api/src/        Worker REST API (TypeScript)      web/src/        SPA (TypeScript)        web/public/   index.html, frames/, favicon
db/schema.sql   schema reference                   scripts/        build, seed preview     tests/e2e/    full browser verification
tests/examples/ course-style Playwright specs      test/           node:test build checks  .github/      CI workflow
```

## Legal

Fictional data only. Original name styling, logo and palette; nothing is copied from any real provider's brand or copy.
