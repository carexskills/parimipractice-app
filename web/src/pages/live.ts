// Section 3 live pages: provider waiting room (WebSocket + re-sorting schedule table), one-page booking (booking_v2),
// admin 10,000-patient directory (virtual grid) and audit history (infinite scroll).
import { cx, esc, $, R, rid, api, session, toast, load, skelRows, badge, fmtTime, sleep } from '../core';
import { addRoute, onLeave } from '../app';
import { slotPickerShared, nextWeekdayShared } from './shared';

const STAFF = ['doctor', 'nurse', 'frontdesk', 'admin'] as const;
const hashParams = () => new URLSearchParams(location.hash.split('?')[1] || '');

// ---------- Live waiting room (WebSocket) ----------
const ORDER: Record<string, number> = { 'checked-in': 0, 'in-room': 1, booked: 2, done: 3, 'no-show': 4 };
const LABEL: Record<string, string> = { 'checked-in': 'Checked in', 'in-room': 'In room', booked: 'Booked', done: 'Done', 'no-show': 'No-show' };
addRoute({ path: '/provider/waiting-room', roles: [...STAFF], title: 'Waiting room', nav: { section: 'nav.sec.clinical', icon: 'users' }, render: (el) => {
  const ids = R('conn', 'count', 'banner', 'queue', 'table', 'log', 'meta');
  el.innerHTML = `<div class="${cx('stack')}">
    <div class="${cx('row spread')}"><div class="${cx('row')}"><h2 style="margin:0">Live waiting room</h2><span class="${cx('badge b-amber')}" role="status" aria-label="Patients waiting" id="${ids.count}" data-testid="waiting-count">0</span></div>
      <div class="${cx('row')}"><span class="${cx('muted small')}" id="${ids.meta}"></span><span class="${cx('badge')}" role="status" aria-label="Connection status" id="${ids.conn}">Connecting…</span></div></div>
    <div id="${ids.banner}"></div>
    <div class="${cx('grid g21')}"><section class="${cx('card')}" aria-labelledby="${ids.table}h"><div class="${cx('cardhead')}"><h3 id="${ids.table}h">Today's schedule</h3><span class="${cx('muted small')}">Re-sorts live: checked in → in room → booked → done</span></div><div class="${cx('tablewrap')}" id="${ids.table}">${skelRows(6, 36)}</div></section>
      <div class="${cx('stack')}"><section class="${cx('card')}" aria-labelledby="${ids.queue}h"><div class="${cx('cardhead')}"><h3 id="${ids.queue}h">Waiting now</h3></div><ul class="${cx('feed')}" id="${ids.queue}" aria-label="Waiting room queue" style="list-style:none;margin:0;padding:0"></ul></section>
      <section class="${cx('card')}" aria-labelledby="${ids.log}h"><div class="${cx('cardhead')}"><h3 id="${ids.log}h">Live events</h3><span class="${cx('live')}">Live</span></div><div class="${cx('feed')}" id="${ids.log}" role="log" aria-label="Live events" style="max-height:260px"></div></section></div></div></div>`;
  type Item = { id: string; patient_name: string; mrn: string; start: string; status: string; reason?: string; checkedInAt?: number; walkIn?: boolean };
  let items: Item[] = []; let alive = true; let ws: WebSocket | null = null; let attempts = 0; let pollTimer = 0; let reconnectTimer = 0;
  const setConn = (text: string, kind: string) => { const c = $(ids.conn); if (c) { c.textContent = text; c.className = cx('badge ' + kind); } };
  const logEvent = (text: string) => { const l = $(ids.log); if (!l) return; const d = document.createElement('div'); d.className = cx('feeditem'); d.innerHTML = `<time>${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</time><span>${esc(text)}</span>`; l.prepend(d); while (l.children.length > 30) l.lastElementChild!.remove(); };
  const paint = () => {
    if (!$(ids.table)) return;
    const sorted = [...items].sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9) || (a.status === 'checked-in' ? (a.checkedInAt ?? 0) - (b.checkedInAt ?? 0) : a.start.localeCompare(b.start)));
    const waiting = sorted.filter((a) => a.status === 'checked-in');
    $(ids.count).textContent = String(waiting.length);
    $(ids.table).innerHTML = `<table class="${cx('table')}" aria-label="Today's schedule"><thead><tr><th>Patient</th><th>MRN</th><th>Time</th><th>Status</th><th><span class="${cx('muted')}">Action</span></th></tr></thead><tbody>${sorted.map((a) => `<tr id="${rid('row')}" data-row="${rid('r')}"><td><b>${esc(a.patient_name)}</b>${a.walkIn ? ` <span class="${cx('badge b-blue')}">Walk-in</span>` : ''}</td><td>${esc(a.mrn)}</td><td>${a.walkIn ? 'Walk-in' : fmtTime(a.start)}</td><td>${badge(a.status)}</td><td>${a.status === 'booked' ? `<button class="${cx('btn sm')}" data-checkin="${esc(a.id)}">Check in</button>` : ''}</td></tr>`).join('')}</tbody></table>`;
    $(ids.queue).innerHTML = waiting.length ? waiting.map((a, i) => `<li class="${cx('feeditem')}"><time>#${i + 1}</time><span><b>${esc(a.patient_name)}</b> · ${esc(a.mrn)}</span></li>`).join('') : `<li class="${cx('empty')}">No one is waiting</li>`;
    $(ids.table).querySelectorAll<HTMLButtonElement>('button[data-checkin]').forEach((b) => (b.onclick = async () => {
      const a = items.find((x) => x.id === b.dataset.checkin); if (!a) return; b.disabled = true;
      try { await api('PATCH', `/appointments/${a.id}`, { status: 'checked-in' }); a.status = 'checked-in'; a.checkedInAt = Date.now(); toast(`${a.patient_name} checked in`); logEvent(`You checked in ${a.patient_name}`); paint(); }
      catch (e: any) { toast(e.message, 'err'); b.disabled = false; }
    }));
  };
  const apply = (m: any) => {
    if (m.type === 'snapshot') { for (const [id, st] of Object.entries(m.statuses || {})) { const a = items.find((x) => x.id === id); if (a && a.status !== st) { a.status = st as string; if (st === 'checked-in') a.checkedInAt ??= Date.now(); } } logEvent(`Connected · ${m.waiting ?? 0} waiting`); }
    else if (m.type === 'patient_checked_in') {
      let a = items.find((x) => x.id === m.appointmentId);
      if (!a) { a = { id: m.appointmentId, patient_name: m.patientName || 'Walk-in patient', mrn: m.mrn || '', start: m.start || new Date().toISOString().slice(0, 16), status: 'booked', walkIn: !!m.walkIn || !items.length }; items.push(a); }
      if (a.status !== 'checked-in') { a.status = 'checked-in'; a.checkedInAt = Date.now(); }
      logEvent(`${a.patient_name} checked in`);
    } else if (m.type === 'status_changed') { const a = items.find((x) => x.id === m.appointmentId); if (a) { a.status = m.status; logEvent(`${a.patient_name} → ${LABEL[m.status] || m.status}`); } }
    else if (m.type === 'patient_left') { items = items.filter((x) => x.id !== m.appointmentId); logEvent(`${m.patientName || 'A patient'} left the queue`); }
    else return;
    paint();
  };
  const poll = async () => { try { const d = await api('GET', '/schedule', undefined, { retry429: false }); for (const r of d.items) { const a = items.find((x) => x.id === r.id); if (a && a.status !== r.status) { a.status = r.status; if (r.status === 'checked-in') a.checkedInAt ??= Date.now(); } } paint(); } catch { /* keep trying */ } };
  const startPolling = () => { if (!pollTimer) pollTimer = window.setInterval(poll, 5000); };
  const stopPolling = () => { clearInterval(pollTimer); pollTimer = 0; };
  const banner = (on: boolean) => { const b = $(ids.banner); if (!b) return; b.innerHTML = on ? `<div class="${cx('alert')}" role="alert" data-testid="reconnecting-banner"><b>Reconnecting…</b> Live updates paused; the table refreshes every 5 s until the connection is back.</div>` : ''; };
  const connect = () => {
    if (!alive) return;
    const demo = new URLSearchParams(location.search).get('queue') === 'demo' || hashParams().get('demo') === 'on';
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/queue?token=${encodeURIComponent(session.token || '')}${demo ? '&demo=on' : ''}`;
    setConn(attempts ? 'Reconnecting…' : 'Connecting…', 'b-amber');
    try { ws = new WebSocket(url); } catch { scheduleReconnect(); return; }
    ws.onopen = () => { attempts = 0; banner(false); stopPolling(); setConn('Live', 'b-green'); };
    ws.onmessage = (ev) => { try { apply(JSON.parse(String(ev.data))); } catch { /* ignore non-JSON */ } };
    ws.onclose = () => { ws = null; if (!alive) return; banner(true); setConn('Reconnecting…', 'b-amber'); logEvent('Connection lost'); startPolling(); scheduleReconnect(); };
  };
  const scheduleReconnect = () => { if (!alive || reconnectTimer) return; const wait = Math.min(8000, 1000 * 2 ** attempts++); reconnectTimer = window.setTimeout(() => { reconnectTimer = 0; connect(); }, wait); };
  onLeave(() => { alive = false; stopPolling(); clearTimeout(reconnectTimer); try { ws?.close(1000, 'left page'); } catch { /* */ } });
  load($(ids.table), () => api('GET', '/schedule'), (d) => {
    items = d.items.map((a: any) => ({ id: a.id, patient_name: a.patient_name, mrn: a.mrn, start: a.start, status: a.status, reason: a.reason, checkedInAt: a.status === 'checked-in' ? Date.parse(a.joined_at || a.start) || 0 : undefined }));
    $(ids.meta).textContent = `${d.provider.name} · ${items.length} patients today`;
    paint(); connect();
  }, skelRows(6, 36));
} });

// ---------- booking_v2: one-page booking form ----------
addRoute({ path: '/patient/book/:id', roles: ['patient'], title: 'Book a visit', render: (el, { id }) => {
  const ids = R('wrap');
  el.innerHTML = `<div id="${ids.wrap}"></div>`;
  const cached = (() => { try { const p = JSON.parse(sessionStorage.getItem('parimipractice.bookProvider') || 'null'); return p && p.id === id ? p : null; } catch { return null; } })();
  load($(ids.wrap), () => (cached ? Promise.resolve(cached) : api('GET', `/providers/${encodeURIComponent(id)}`)), (p: any) => {
    const f = R('h', 'date', 'slots', 'reason', 'confirm', 'err', 'form');
    let date = nextWeekdayShared(), start = '';
    $(ids.wrap).innerHTML = `<section class="${cx('card pad stack')}" aria-labelledby="${f.h}" data-variant="booking_v2" style="max-width:760px">
      <div class="${cx('row spread')}"><h2 id="${f.h}" style="margin:0">Book with ${esc(p.name)}, ${esc(p.title)}</h2><span class="${cx('badge b-blue')}">New booking form</span></div>
      <div class="${cx('muted')}">${esc(p.specialty)} · ${esc(p.clinic_name || '')}${p.city ? `, ${esc(p.city)}, ${esc(p.state)}` : ''}</div>
      <form id="${f.form}" class="${cx('stack')}" aria-label="Book a visit" novalidate>
        <fieldset style="border:0;padding:0;margin:0"><legend class="${cx('lbl')}">Visit type</legend><div class="${cx('row')}"><label><input type="radio" name="vt2" value="In person" checked> In person</label>${p.virtual ? `<label><input type="radio" name="vt2" value="Virtual"> Video visit</label>` : ''}</div></fieldset>
        <div class="${cx('field')}" style="max-width:260px"><label for="${f.date}">Date</label><input class="${cx('input')}" type="date" id="${f.date}" value="${date}" min="${new Date(Date.now() + 86400000).toISOString().slice(0, 10)}"></div>
        <div class="${cx('field')}"><span class="${cx('lbl')}">Time</span><div id="${f.slots}"></div></div>
        <div class="${cx('field')}"><label for="${f.reason}">Reason for visit</label><textarea class="${cx('textarea')}" id="${f.reason}" maxlength="300" placeholder="e.g. Annual physical, follow-up, new symptom"></textarea></div>
        <div id="${f.err}" class="${cx('err')}" role="alert"></div>
        <div class="${cx('row')}"><button type="submit" class="${cx('btn primary')}" id="${f.confirm}" disabled>Confirm booking</button><a class="${cx('btn ghost')}" href="#/patient/find">Back to search</a></div>
      </form></section>`;
    const pick = (s: string) => { start = s; ($(f.confirm) as HTMLButtonElement).disabled = false; };
    const slots = () => { start = ''; ($(f.confirm) as HTMLButtonElement).disabled = true; const dow = new Date(date + 'T12:00:00').getDay(); if (dow === 0 || dow === 6) { $(f.slots).innerHTML = `<p class="${cx('muted')}">No clinic hours on this day. Pick a weekday.</p>`; return; } slotPickerShared($(f.slots), p.id, date, pick); };
    ($(f.date) as HTMLInputElement).onchange = (e) => { date = (e.target as HTMLInputElement).value; slots(); };
    slots();
    ($(f.form) as HTMLFormElement).onsubmit = async (e) => {
      e.preventDefault(); if (!start) return;
      const btn = $(f.confirm) as HTMLButtonElement; btn.disabled = true; btn.textContent = 'Booking…'; $(f.err).textContent = '';
      const type = ($(f.form).querySelector('input[name=vt2]:checked') as HTMLInputElement).value;
      try { await api('POST', '/appointments', { providerId: p.id, start, type, reason: ($(f.reason) as HTMLTextAreaElement).value || 'General visit' }); toast(`Booked: ${p.name}, ${new Date(start).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`); location.hash = '#/patient/appointments'; }
      catch (x: any) { $(f.err).textContent = x.message; btn.disabled = false; btn.textContent = 'Confirm booking'; if (x.code === 'slot_taken') slots(); }
    };
  });
} });

// ---------- Admin: 10,000-patient directory (virtualised) ----------
const DCOLS: [string, string][] = [['mrn', 'MRN'], ['last_name', 'Name'], ['dob', 'DOB'], ['city', 'City'], ['state', 'State'], ['insurer', 'Insurance'], ['status', 'Status']];
addRoute({ path: '/admin/directory', roles: ['admin'], title: 'Patient directory', nav: { section: 'nav.sec.ops', icon: 'users' }, render: (el) => {
  const ids = R('q', 'state', 'count', 'grid');
  el.innerHTML = `<div class="${cx('stack')}"><div class="${cx('card pad')}"><div class="${cx('row')}" style="align-items:flex-end;gap:14px">
      <div class="${cx('field')}" style="flex:2;min-width:220px"><label for="${ids.q}">Search directory</label><input class="${cx('input')}" id="${ids.q}" type="search" placeholder="Name, MRN (PP-009876) or city"></div>
      <div class="${cx('field')}"><label for="${ids.state}">State</label><select class="${cx('select')}" id="${ids.state}"><option value="">All</option>${['AZ', 'CA', 'CO', 'FL', 'GA', 'IL', 'MA', 'NC', 'NY', 'OH', 'TX', 'WA'].map((s) => `<option>${s}</option>`).join('')}</select></div></div></div>
    <div class="${cx('row spread')}"><span id="${ids.count}" class="${cx('muted')}" aria-live="polite"></span><span class="${cx('muted small')}">10,000 fictional patients · only the visible rows exist in the DOM</span></div><div id="${ids.grid}"></div></div>`;
  let view: any[] = []; let sortKey = 'mrn', dir = 1; const H = 36; let seq = 0;
  const build = () => {
    $(ids.grid).innerHTML = `<div class="${cx('vgrid')}" role="grid" aria-label="Patient directory" aria-rowcount="${view.length + 1}" aria-colcount="${DCOLS.length}">
      <div class="${cx('vhead')}" role="row" aria-rowindex="1" style="grid-template-columns:repeat(${DCOLS.length},1fr)">${DCOLS.map(([k, l]) => `<div role="columnheader" aria-sort="${k === sortKey ? (dir > 0 ? 'ascending' : 'descending') : 'none'}"><button data-k="${k}">${l}${k === sortKey ? (dir > 0 ? ' ▲' : ' ▼') : ''}</button></div>`).join('')}</div>
      <div class="${cx('vbody')}" tabindex="0" aria-label="Directory rows, scrollable" data-testid="directory-scroller"><div style="height:${view.length * H}px;position:relative" data-spacer></div></div></div>`;
    const body = $(ids.grid).querySelector('[data-testid=directory-scroller]') as HTMLElement; const spacer = body.querySelector('[data-spacer]') as HTMLElement;
    const renderRows = () => {
      const first = Math.max(0, Math.floor(body.scrollTop / H) - 3), last = Math.min(view.length, first + Math.ceil((body.clientHeight || 560) / H) + 6);
      spacer.innerHTML = view.slice(first, last).map((p, i) => `<div class="${cx('vrow')}" role="row" aria-rowindex="${first + i + 2}" data-mrn="${esc(p.mrn)}" style="top:${(first + i) * H}px;height:${H}px;grid-template-columns:repeat(${DCOLS.length},1fr)">
        <div role="gridcell">${esc(p.mrn)}</div><div role="gridcell"><b>${esc(p.last_name)}, ${esc(p.first_name)}</b></div><div role="gridcell">${esc(p.dob)}</div><div role="gridcell">${esc(p.city)}</div><div role="gridcell">${esc(p.state)}</div><div role="gridcell">${esc(p.insurer)}</div><div role="gridcell">${esc(p.status)}</div></div>`).join('');
    };
    body.onscroll = renderRows; renderRows();
    $(ids.grid).querySelectorAll<HTMLButtonElement>('button[data-k]').forEach((b) => (b.onclick = () => { if (sortKey === b.dataset.k) dir = -dir; else { sortKey = b.dataset.k!; dir = 1; } fetchIt(); }));
  };
  const fetchIt = () => {
    const my = ++seq; const q = ($(ids.q) as HTMLInputElement).value.trim(); const st = ($(ids.state) as HTMLSelectElement).value;
    $(ids.count).textContent = 'Loading…';
    load($(ids.grid), () => api('GET', `/directory?limit=10000&q=${encodeURIComponent(q)}&state=${encodeURIComponent(st)}&sort=${sortKey}&dir=${dir > 0 ? 'asc' : 'desc'}`), (d) => {
      if (my !== seq) return; view = d.items; $(ids.count).textContent = d.matched === d.total ? `Showing all ${d.total.toLocaleString('en-US')} patients` : `${d.matched.toLocaleString('en-US')} of ${d.total.toLocaleString('en-US')} patients match`; build();
    }, skelRows(8, 34));
  };
  let deb = 0; ($(ids.q) as HTMLInputElement).oninput = () => { clearTimeout(deb); deb = window.setTimeout(fetchIt, 350); };
  ($(ids.state) as HTMLSelectElement).onchange = fetchIt;
  fetchIt();
} });

// ---------- Admin: audit history with infinite scroll ----------
addRoute({ path: '/admin/audit/history', roles: ['admin'], title: 'Audit history', render: (el) => {
  const ids = R('feed', 'count', 'sentinel');
  el.innerHTML = `<section class="${cx('card')}"><div class="${cx('cardhead')}"><div class="${cx('row')}"><h3>Audit history</h3><span class="${cx('muted small')}" id="${ids.count}" aria-live="polite"></span></div><a class="${cx('small')}" href="#/admin/audit">Back to live audit log</a></div>
    <div class="${cx('feed')}" style="max-height:640px" data-testid="history-scroller"><div role="feed" aria-label="Audit history" aria-busy="true" id="${ids.feed}"></div><div id="${ids.sentinel}" style="padding:14px;text-align:center" class="${cx('muted small')}">Loading older entries…</div></div></section>`;
  let before: number | null = null; let loaded = 0; let total = 0; let busy = false; let done = false;
  const more = async () => {
    if (busy || done) return; busy = true; $(ids.feed).setAttribute('aria-busy', 'true');
    try {
      const d = await api('GET', `/audit/history?limit=50${before ? `&before=${before}` : ''}`);
      if (!$(ids.feed)) return;
      total = d.total; loaded += d.items.length; before = d.nextBefore;
      $(ids.feed).insertAdjacentHTML('beforeend', d.items.map((r: any) => `<article class="${cx('feeditem')}" data-testid="history-row" aria-label="${esc(r.id)}" aria-posinset="${total - r.n + 1}" aria-setsize="${total}"><time>${new Date(r.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time><span><b>${esc(r.actor)}</b> · ${esc(r.action)} · ${esc(r.target)} <span class="${cx('muted small')}">${esc(r.id)}</span></span></article>`).join(''));
      $(ids.count).textContent = `Loaded ${loaded.toLocaleString('en-US')} of ${total.toLocaleString('en-US')}`;
      if (!d.nextBefore || d.nextBefore <= 1 || !d.items.length) { done = true; $(ids.sentinel).textContent = 'You have reached the beginning of the audit log.'; }
    } catch (e: any) { if ($(ids.sentinel)) $(ids.sentinel).textContent = `Could not load older entries (${e.status || 'network'}). Scroll to retry.`; }
    finally { busy = false; $(ids.feed)?.setAttribute('aria-busy', 'false'); }
  };
  const scroller = el.querySelector('[data-testid=history-scroller]') as HTMLElement;
  const io = new IntersectionObserver((en) => { if (en[0].isIntersecting) more(); }, { root: scroller, rootMargin: '120px' }); io.observe($(ids.sentinel)); onLeave(() => io.disconnect());
  more();
} });
