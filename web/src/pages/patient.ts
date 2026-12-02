// Patient portal.
import { cx, esc, $, R, api, session, toast, load, skel, skelRows, badge, money, fmtDate, fmtDateTime, fmtTime, overlay, datePicker, lineChart, downloadCsv, errorBox, sleep } from '../core';
import { t } from '../i18n';
import { addRoute, onLeave } from '../app';
import { pharmacyConnect, nearestClinic, copyMemberId } from './s5w';
import { visitReminder } from './s6w';
import { slotPickerShared } from './shared';
import { bookingV2 } from '../extras';

const P = ['patient'] as const;
const nav = (icon: string, section = 'nav.sec.care') => ({ section, icon });
const nextWeekday = () => { const d = new Date(); do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6); return d.toISOString().slice(0, 10); };

// ---------- Home ----------
addRoute({ path: '/patient/home', roles: [...P], title: 'nav.home', nav: nav('home'), render: (el) => {
  const u = session.user!; const ids = R('banner', 'next', 'tiles', 'bannerBtn');
  el.innerHTML = `<div class="${cx('stack')}"><div><h2 style="font-size:20px">${t('home.hello')}, ${esc(u.name.split(' ')[0])}</h2><p class="${cx('muted')}">${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })} · ParimiPractice Riverbend Clinic, San Jose</p></div>
    <div id="${ids.banner}">${skel(76)}</div>
    <div class="${cx('grid g21')}"><section class="${cx('card')}" aria-labelledby="${ids.next}h"><div class="${cx('cardhead')}"><h3 id="${ids.next}h">${t('home.next')}</h3><a href="#/patient/appointments" class="${cx('small')}">All appointments</a></div><div class="${cx('pad')}" id="${ids.next}"></div></section>
      <section class="${cx('card')}"><div class="${cx('cardhead')}"><h3>Quick actions</h3></div><div class="${cx('pad stack')}"><a class="${cx('btn primary')}" href="#/patient/find">Book a visit</a><a class="${cx('btn')}" href="#/patient/messages">Message my care team</a><a class="${cx('btn')}" href="#/patient/meds">Refill a prescription</a><a class="${cx('btn')}" href="#/patient/billing">Pay a bill</a></div></section></div>
    <div class="${cx('grid g3')}" id="${ids.tiles}">${skel(96)}${skel(96)}${skel(96)}</div></div>`;
  load($(ids.banner), () => api('GET', '/flags'), (f) => {
    const v = f.evaluated.portal_banner; if (v === 'off') { $(ids.banner).innerHTML = ''; return; }
    const copy = v === 'B' ? ['It’s time for your annual physical', 'Most plans cover it at no cost. Book in under a minute.', 'Book my physical'] : ['Flu shots are here', 'Walk in at any ParimiPractice clinic, or book a time that suits you.', 'Find a flu shot'];
    $(ids.banner).innerHTML = `<div class="${cx(v === 'B' ? 'banner vb' : 'banner')}" data-testid="promo-banner" data-variant="${v}" role="region" aria-label="Announcement"><div><b style="font-size:16px">${copy[0]}</b><p>${copy[1]}</p></div><a class="${cx('btn')}" href="#/patient/find">${copy[2]}</a></div>`;
  }, skel(76));
  load($(ids.next), () => api('GET', '/appointments'), (d) => {
    const up = d.items.filter((a: any) => a.status !== 'cancelled' && a.status !== 'done' && Date.parse(a.start) > Date.now() - 3 * 3600000).sort((a: any, b: any) => a.start.localeCompare(b.start));
    const a = up[0];
    $(ids.next).innerHTML = a ? `<div class="${cx('row spread')}"><div><b style="font-size:17px">${fmtDateTime(a.start)}</b><div>${esc(a.provider_name)}, ${esc(a.provider_title)} · ${esc(a.specialty)}</div><div class="${cx('muted')}">${a.type === 'Virtual' ? 'Video visit' : esc(a.clinic_name)} · ${esc(a.reason)}</div></div>
      <div class="${cx('row')}">${badge(a.status)}${a.type === 'Virtual' ? `<a class="${cx('btn primary')}" href="#/patient/visit/${a.id}">${t('appt.join')}</a>` : ''}</div></div>` : `<p class="${cx('muted')}">No upcoming visits. <a href="#/patient/find">Book one</a>.</p>`;
    if (a) { const rm = document.createElement('div'); $(ids.next).appendChild(rm); visitReminder(rm, a); }
    const msgsP = api('GET', '/messages'); const billsP = api('GET', '/bills'); const rxP = api('GET', '/prescriptions');
    Promise.allSettled([msgsP, billsP, rxP]).then(([m, b, r]) => {
      const tile = (label: string, val: string, href: string, sub: string) => `<a class="${cx('card kpi')}" href="${href}" style="text-decoration:none;color:inherit"><div class="${cx('label')}">${label}</div><div class="${cx('value')}">${val}</div><div class="${cx('muted small')}">${sub}</div></a>`;
      const due = b.status === 'fulfilled' ? b.value.items.filter((x: any) => x.status !== 'Paid').reduce((s: number, x: any) => s + x.amount_cents, 0) : null;
      $(ids.tiles) && ($(ids.tiles).innerHTML = tile('Messages', m.status === 'fulfilled' ? String(m.value.items.length) : '—', '#/patient/messages', 'in your care-team thread') + tile('Balance due', due === null ? '—' : money(due), '#/patient/billing', 'pay online in seconds') + tile('Active prescriptions', r.status === 'fulfilled' ? String(r.value.items.filter((x: any) => x.status !== 'Completed').length) : '—', '#/patient/meds', 'refill with one tap'));
    });
  }, skelRows(2, 30));
} });

// ---------- Find care (+ booking) ----------
addRoute({ path: '/patient/find', roles: [...P], title: 'nav.find', nav: nav('search'), render: (el) => {
  const ids = R('q', 'spec', 'state', 'virt', 'list', 'sentinel', 'count');
  el.innerHTML = `<div class="${cx('stack')}"><div class="${cx('card pad')}"><h2 style="margin-bottom:12px">${t('find.title')}</h2>
    <div class="${cx('row')}" style="align-items:flex-end;gap:14px"><div class="${cx('field')}" style="flex:2;min-width:220px"><label for="${ids.q}">${t('common.search')}</label><input class="${cx('input')}" id="${ids.q}" type="search" placeholder="Name, specialty or city"></div>
      <cx-select id="${ids.spec}" label="Specialty" options='${JSON.stringify(['Primary Care', 'Pediatrics', 'Cardiology', 'Dermatology', 'Endocrinology', 'Orthopedics', 'Behavioral Health', "Women's Health", 'Neurology', 'Physical Therapy']).replace(/'/g, '&#39;')}' style="flex:1"></cx-select>
      <div class="${cx('field')}"><label for="${ids.state}">State</label><select class="${cx('select')}" id="${ids.state}"><option value="">All states</option>${['AZ', 'CA', 'CO', 'FL', 'GA', 'IL', 'MA', 'NC', 'NY', 'OH', 'TX', 'WA'].map((s) => `<option>${s}</option>`).join('')}</select></div>
      <label style="padding-bottom:10px"><input type="checkbox" id="${ids.virt}"> ${t('find.virtual')}</label></div></div>
    <p class="${cx('muted small')}" id="${ids.count}" aria-live="polite"></p><div class="${cx('stack')}" id="${ids.list}"></div><div id="${ids.sentinel}" style="padding:16px;text-align:center"></div></div>`;
  { const geo = document.createElement('div'); geo.style.marginTop = '12px'; el.querySelector('h2')!.parentElement!.appendChild(geo); nearestClinic(geo); }
  let page = 0, hasMore = true, busy = false, gen = 0;
  const params = () => { const q = ($(ids.q) as HTMLInputElement).value; const spec = ($(ids.spec) as any).value || ''; const st = ($(ids.state) as HTMLSelectElement).value; const v = ($(ids.virt) as HTMLInputElement).checked ? '1' : ''; return `q=${encodeURIComponent(q)}&specialty=${encodeURIComponent(spec)}&state=${st}&virtual=${v}`; };
  const more = async () => {
    if (busy || !hasMore) return; busy = true; const my = gen; const s = $(ids.sentinel);
    s.innerHTML = `<span class="${cx('spinner')}"></span> Loading more providers…`;
    try {
      const d = await api('GET', `/providers?page=${page + 1}&size=8&${params()}`); if (my !== gen) return;
      page = d.page; hasMore = d.hasMore; $(ids.count).textContent = `${d.total} providers match`;
      d.items.forEach((p: any) => { const c = document.createElement('cx-provider-card'); c.setAttribute('data-provider', JSON.stringify(p)); $(ids.list).appendChild(c); });
      s.innerHTML = hasMore ? '' : `<span class="${cx('muted small')}">${d.total ? 'You’ve reached the end of the list.' : 'No providers match. Try fewer filters.'}</span>`;
    } catch (e: any) { const b = errorBox(e, () => { busy = false; more(); }); s.innerHTML = b.html; b.bind(); return; }
    finally { if (my === gen) busy = false; }
  };
  const reset = () => { if (!$(ids.list)) return; gen++; page = 0; hasMore = true; busy = false; $(ids.list).innerHTML = ''; more(); };
  let deb = 0; $(ids.q).oninput = () => { clearTimeout(deb); deb = window.setTimeout(reset, 400); };
  $(ids.spec).addEventListener('change', reset); $(ids.state).onchange = reset; $(ids.virt).onchange = reset;
  const io = new IntersectionObserver((en) => en[0].isIntersecting && more(), { rootMargin: '200px' }); io.observe($(ids.sentinel)); onLeave(() => io.disconnect());
  $(ids.list).addEventListener('book', (e: any) => { if (bookingV2()) { sessionStorage.setItem('parimipractice.bookProvider', JSON.stringify(e.detail)); location.hash = '#/patient/book/' + encodeURIComponent(e.detail.id); } else bookingDrawer(e.detail); });
  more();
} });

const slotPicker = slotPickerShared;

function bookingDrawer(p: any) {
  const ids = R('cal', 'slots', 'reason', 'type', 'confirm', 'err', 'copay');
  let date = nextWeekday(), start = '';
  const d = overlay('drawer', `Book with ${p.name}, ${p.title}`, `<div class="${cx('muted')}">${esc(p.specialty)} · ${esc(p.clinic_name)}, ${esc(p.city)}, ${esc(p.state)}</div>
    <fieldset style="border:0;padding:0;margin:0"><legend class="${cx('lbl')}">Visit type</legend><div class="${cx('row')}" id="${ids.type}"><label><input type="radio" name="vt" value="In person" checked> In person</label>${p.virtual ? `<label><input type="radio" name="vt" value="Virtual"> Video visit</label>` : ''}</div></fieldset>
    <div class="${cx('field')}"><span class="${cx('lbl')}">Date</span><div id="${ids.cal}"></div></div>
    <div class="${cx('field')}"><span class="${cx('lbl')}">Time</span><div id="${ids.slots}"></div></div>
    <div class="${cx('field')}"><label for="${ids.reason}">Reason for visit</label><textarea class="${cx('textarea')}" id="${ids.reason}" maxlength="300" placeholder="e.g. Annual physical, follow-up, new symptom"></textarea></div>
    <div id="${ids.copay}" aria-live="polite"></div>
    <div id="${ids.err}" class="${cx('err')}" role="alert"></div>
    <button class="${cx('btn primary')}" id="${ids.confirm}" disabled>${t('common.confirm')} booking</button>`);
  d.el.dataset.overlay = '1';
  const quote = async () => {
    const type = (d.el.querySelector('input[name=vt]:checked') as HTMLInputElement).value;
    try {
      const q = await api('GET', `/copay?providerId=${encodeURIComponent(p.id)}&type=${encodeURIComponent(type)}`);
      if (d.el.isConnected) $(ids.copay).innerHTML = `<div data-testid="booking-copay">Your copay: ${esc(q.copay)}</div><small class="${cx('muted')}">Silver plan · standard visit</small>`;
    } catch (e: any) { if (d.el.isConnected) $(ids.err).textContent = e.message; }
  };
  void quote();
  $(ids.type).onchange = () => { void quote(); };
  const pick = (s: string) => { start = s; ($(ids.confirm) as HTMLButtonElement).disabled = false; };
  datePicker($(ids.cal), { value: date, disablePast: true, disableWeekends: true, onChange: (v) => { date = v; start = ''; ($(ids.confirm) as HTMLButtonElement).disabled = true; slotPicker($(ids.slots), p.id, date, pick); } });
  slotPicker($(ids.slots), p.id, date, pick);
  $(ids.confirm).onclick = async () => {
    const btn = $(ids.confirm) as HTMLButtonElement; btn.disabled = true; btn.innerHTML = `<span class="${cx('spinner')}"></span> Booking…`; $(ids.err).textContent = '';
    const type = (d.el.querySelector('input[name=vt]:checked') as HTMLInputElement).value;
    try { const booked = await api('POST', '/appointments', { providerId: p.id, start, type, reason: ($(ids.reason) as HTMLTextAreaElement).value || 'General visit' }); d.close(); toast(`Booked: ${p.name}, ${fmtDateTime(start)}`); const done = R('done');
      const confirmation = overlay('modal', 'Visit booked', `<p><b>${fmtDateTime(start)}</b></p><p>Copay due at visit: <span data-testid="confirmation-copay">${money(booked.copay_cents)}</span></p><button class="${cx('btn primary')}" id="${done.done}">Done</button>`);
      $(done.done).onclick = () => { confirmation.close(); location.hash = '#/patient/appointments'; };
    }
    catch (e: any) { $(ids.err).textContent = e.message; btn.disabled = false; btn.textContent = `${t('common.confirm')} booking`; if (e.code === 'slot_taken') slotPicker($(ids.slots), p.id, date, pick); }
  };
}

// ---------- Appointments ----------
addRoute({ path: '/patient/appointments', roles: [...P], title: 'nav.appointments', nav: nav('cal'), render: (el) => {
  const ids = R('tabs', 'list'); let tab: 'up' | 'past' = 'up';
  el.innerHTML = `<div class="${cx('card')}"><div class="${cx('pad')}" style="padding-bottom:0"><div class="${cx('tabs')}" role="tablist" id="${ids.tabs}"><button role="tab" aria-selected="true" data-t="up">${t('appt.upcoming')}</button><button role="tab" aria-selected="false" data-t="past">${t('appt.past')}</button></div></div><div class="${cx('pad')}" id="${ids.list}" role="tabpanel"></div></div>`;
  const draw = () => load($(ids.list), () => api('GET', '/appointments'), (d) => {
    const now = Date.now() - 3 * 3600000;
    const items = d.items.filter((a: any) => tab === 'up' ? (Date.parse(a.start) >= now && !['done', 'cancelled'].includes(a.status)) : (Date.parse(a.start) < now || ['done', 'cancelled'].includes(a.status))).sort((a: any, b: any) => tab === 'up' ? a.start.localeCompare(b.start) : b.start.localeCompare(a.start));
    if (!items.length) { $(ids.list).innerHTML = `<div class="${cx('empty')}">Nothing here yet.</div>`; return; }
    $(ids.list).innerHTML = `<div class="${cx('tablewrap')}"><table class="${cx('table')}"><thead><tr><th>When</th><th>Provider</th><th>Where</th><th>Status</th><th><span class="${cx('muted')}">Actions</span></th></tr></thead><tbody>${items.map((a: any) => `<tr data-id="${a.id}"><td><b>${fmtDateTime(a.start)}</b><div class="${cx('muted small')}">${esc(a.reason)}</div></td><td>${esc(a.provider_name)}, ${esc(a.provider_title)}<div class="${cx('muted small')}">${esc(a.specialty)}</div></td><td>${a.type === 'Virtual' ? 'Video visit' : esc(a.clinic_name)}</td><td>${badge(a.status)}${a.status === 'done' ? `<div class="${cx('muted small')}" data-testid="dx-code">Dx Z00.00</div>` : ''}</td>
      <td><div class="${cx('row')}">${tab === 'up' ? `${a.type === 'Virtual' ? `<a class="${cx('btn sm primary')}" href="#/patient/visit/${a.id}">${t('appt.join')}</a>` : ''}<button class="${cx('btn sm')}" data-act="receipt">Receipt</button><button class="${cx('btn sm')}" data-act="resched">${t('appt.reschedule')}</button><button class="${cx('btn sm danger')}" data-act="cancel">${t('appt.cancel')}</button>` : a.status === 'done' ? `<button class="${cx('btn sm')}" data-act="summary">${t('appt.summary')} ↗</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>`;
    $(ids.list).querySelectorAll<HTMLButtonElement>('button[data-act]').forEach((b) => (b.onclick = async () => {
      const a = items.find((x: any) => x.id === b.closest('tr')!.dataset.id);
      if (b.dataset.act === 'receipt') {
        try {
          const cents = a.copay_cents ?? (await api('GET', `/copay?providerId=${encodeURIComponent(a.provider_id)}&type=${encodeURIComponent(a.type)}`)).copayCents;
          const ids = R('closeReceipt');
          const receipt = overlay('modal', 'Visit receipt', `<p>${esc(a.provider_name)}, ${esc(a.provider_title)}</p><p>${fmtDateTime(a.start)}</p><p>Copay: <span data-testid="receipt-copay">${money(cents)}</span></p><button class="${cx('btn')}" id="${ids.closeReceipt}">Close</button>`);
          $(ids.closeReceipt).onclick = receipt.close;
        } catch (e: any) { toast(e.message, 'err'); }
      } else if (b.dataset.act === 'cancel') {
        if (!confirm(`Cancel your visit with ${a.provider_name} on ${fmtDateTime(a.start)}?`)) return;
        b.disabled = true; try { await api('PATCH', `/appointments/${a.id}`, { status: 'cancelled' }); toast('Visit cancelled.'); draw(); } catch (e: any) { toast(e.message, 'err'); b.disabled = false; }
      } else if (b.dataset.act === 'resched') rescheduleDrawer(a, draw);
      else if (b.dataset.act === 'summary') window.open(`/frames/summary.html?id=${encodeURIComponent(a.id)}`, '_blank');
    }));
  });
  $(ids.tabs).querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => { tab = b.dataset.t as any; $(ids.tabs).querySelectorAll('button').forEach((x) => x.setAttribute('aria-selected', String(x === b))); draw(); }));
  draw();
} });

function rescheduleDrawer(a: any, after: () => void) {
  const ids = R('cal', 'slots', 'save', 'err'); let date = nextWeekday(), start = '';
  const d = overlay('drawer', t('appt.reschedule'), `<p>Current: <b>${fmtDateTime(a.start)}</b> with ${esc(a.provider_name)}</p><div class="${cx('field')}"><span class="${cx('lbl')}">New date</span><div id="${ids.cal}"></div></div><div class="${cx('field')}"><span class="${cx('lbl')}">New time</span><div id="${ids.slots}"></div></div><div class="${cx('err')}" id="${ids.err}" role="alert"></div><button class="${cx('btn primary')}" id="${ids.save}" disabled>Save new time</button>`);
  d.el.dataset.overlay = '1';
  const pick = (s: string) => { start = s; ($(ids.save) as HTMLButtonElement).disabled = false; };
  datePicker($(ids.cal), { value: date, disablePast: true, disableWeekends: true, onChange: (v) => { date = v; slotPicker($(ids.slots), a.provider_id, v, pick); } });
  slotPicker($(ids.slots), a.provider_id, date, pick);
  $(ids.save).onclick = async () => { try { await api('PATCH', `/appointments/${a.id}`, { start }); d.close(); toast(`Rescheduled to ${fmtDateTime(start)}`); after(); } catch (e: any) { $(ids.err).textContent = e.message; } };
}

// ---------- Virtual visit waiting room ----------
addRoute({ path: '/patient/visit/:id', roles: [...P], title: 'Virtual visit', render: async (el, { id }) => {
  const ids = R('status', 'steps', 'video', 'leave', 'start');
  const steps = [['checking-in', 'Device check'], ['in-queue', 'In the queue'], ['provider-reviewing', 'Provider reviewing chart'], ['ready', 'Ready']];
  el.innerHTML = `<div class="${cx('grid g21')}"><section class="${cx('card pad stack')}"><div class="${cx('video')}" id="${ids.video}"><div style="text-align:center"><div class="${cx('spinner')}" style="width:34px;height:34px"></div><p>Waiting room</p></div></div>
    <div class="${cx('steps')}" id="${ids.steps}">${steps.map(([k, l]) => `<div class="${cx('step')}" data-phase="${k}">${l}</div>`).join('')}</div>
    <p id="${ids.status}" role="status" aria-live="polite" style="font-size:16px;font-weight:600">Joining…</p>
    <div class="${cx('row')}"><button class="${cx('btn primary')}" id="${ids.start}" disabled>Start video visit</button><button class="${cx('btn')}" id="${ids.start}w" disabled>Join in a new window</button><button class="${cx('btn danger')}" id="${ids.leave}">Leave waiting room</button></div></section>
    <aside class="${cx('card pad stack')}"><h3>Before your visit</h3><ul style="margin:0;padding-left:18px"><li>Find a quiet, private space</li><li>Have your medication list ready</li><li>Use headphones if you can</li></ul><p class="${cx('muted small')}">Status updates live; you can keep this tab open.</p></aside></div>`;
  let alive = true; let provName = 'your provider'; onLeave(() => (alive = false));
  $(ids.leave).onclick = () => { location.hash = '#/patient/appointments'; };
  try { await api('POST', `/visits/${id}/join`); } catch (e: any) { $(ids.status).textContent = e.message; return; }
  while (alive) {
    try {
      const s = await api('GET', `/visits/${id}/status`, undefined, { retry429: true });
      if (!alive) break; const idx = steps.findIndex(([k]) => k === s.phase);
      $(ids.steps).querySelectorAll<HTMLElement>('[data-phase]').forEach((n, i) => (n.className = cx('step ' + (i < idx ? 'done' : i === idx ? 'on' : ''))));
      $(ids.status).textContent = s.message + (s.phase === 'in-queue' ? ` Position: ${s.position}` : '');
      if (s.provider) provName = s.provider;
      if (s.phase === 'ready') { ($(ids.start) as HTMLButtonElement).disabled = false; ($(ids.start + 'w') as HTMLButtonElement).disabled = false; break; }
    } catch (e: any) { if ($(ids.status)) $(ids.status).textContent = `Connection issue (${e.status || 'network'}). Reconnecting…`; }
    await sleep(2000);
  }
  if (!alive) return;
  $(ids.start + 'w').onclick = () => { const w = window.open(`/frames/telehealth.html?visit=${encodeURIComponent(id)}&provider=${encodeURIComponent(provName)}&popup=1`, `pp-telehealth-${id}`, 'popup,width=960,height=720'); if (!w) toast('Your browser blocked the video window. Allow pop-ups or use Start video visit.', 'err'); };
  $(ids.start).onclick = () => {
    let sec = 0; $(ids.video).innerHTML = `<div style="text-align:center"><b style="font-size:18px">Connected with your provider</b><p data-testid="call-timer">00:00</p></div><span class="${cx('badge b-green')}" style="position:absolute;top:12px;left:12px">● Live · encrypted</span>`;
    const tm = setInterval(() => { sec++; const n = $(ids.video)?.querySelector('[data-testid=call-timer]'); if (n) n.textContent = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`; }, 1000); onLeave(() => clearInterval(tm));
    ($(ids.start) as HTMLButtonElement).disabled = true; $(ids.leave).textContent = 'End visit';
    const room = document.createElement('iframe'); room.className = cx('iframe'); room.title = 'Telehealth room'; room.dataset.testid = 'telehealth-frame'; room.style.height = '420px';
    room.src = `/frames/telehealth.html?visit=${encodeURIComponent(id)}&provider=${encodeURIComponent(provName)}`; $(ids.start).closest('section')?.appendChild(room);
  };
} });

// ---------- Messages ----------
addRoute({ path: '/patient/messages', roles: [...P], title: 'nav.messages', nav: nav('chat'), render: (el) => {
  const ids = R('chat', 'form', 'body', 'send', 'typing', 'count');
  el.innerHTML = `<div class="${cx('card')}"><div class="${cx('cardhead')}"><div><h3>Care team · ParimiPractice Riverbend Clinic</h3><span class="${cx('muted small')}">Dr. Daniel Okafor · Grace Liu, RN</span></div><span class="${cx('badge b-teal')}">Secure</span></div>
    <div class="${cx('pad stack')}"><div class="${cx('chat')}" id="${ids.chat}" role="log" aria-live="polite" aria-label="Conversation">${skelRows(3, 50)}</div><div id="${ids.typing}" class="${cx('muted small')}" aria-live="polite"></div>
    <form id="${ids.form}" class="${cx('stack')}"><label for="${ids.body}" class="${cx('lbl')}">New message</label><textarea class="${cx('textarea')}" id="${ids.body}" placeholder="${t('msg.placeholder')}" maxlength="2000"></textarea>
      <div class="${cx('row spread')}"><span class="${cx('muted small')}" id="${ids.count}">0 / 2000 · Enter to send, Shift+Enter for a new line</span><button class="${cx('btn primary')}" id="${ids.send}" type="submit">${t('msg.send')}</button></div>
      <p class="${cx('small muted')}" style="margin:0">Not for emergencies. If this is an emergency, call 911.</p></form></div></div>`;
  const me = session.user!;
  let known = 0;
  const paint = (items: any[]) => { const c = $(ids.chat); if (!c) return; c.innerHTML = items.map((m) => `<div class="${cx(m.sender_role === 'patient' ? 'msg mine' : 'msg')}" data-testid="message"><small>${esc(m.sender)} · ${new Date(m.visible_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small>${esc(m.body)}</div>`).join(''); c.scrollTop = c.scrollHeight; known = items.length; };
  load($(ids.chat), () => api('GET', '/messages'), (d) => paint(d.items), skelRows(3, 50));
  const body = $(ids.body) as HTMLTextAreaElement;
  body.oninput = () => ($(ids.count).textContent = `${body.value.length} / 2000 · Enter to send, Shift+Enter for a new line`);
  body.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ($(ids.form) as HTMLFormElement).requestSubmit(); } };
  let alive = true; onLeave(() => (alive = false));
  $(ids.form).onsubmit = async (e) => {
    e.preventDefault(); const text = body.value.trim(); if (!text) { toast('Write a message first.', 'err'); return; }
    const btn = $(ids.send) as HTMLButtonElement; btn.disabled = true;
    try { await api('POST', '/messages', { body: text }); body.value = ''; body.dispatchEvent(new Event('input')); const d = await api('GET', '/messages'); paint(d.items); toast('Message sent securely.');
      $(ids.typing).innerHTML = `<span class="${cx('spinner')}" style="width:12px;height:12px"></span> Care team is typing…`;
      const base = known;
      for (let i = 0; i < 8 && alive; i++) { await sleep(2000); const n = await api('GET', '/messages').catch(() => null); if (n && n.items.length > base) { paint(n.items); break; } }
      if ($(ids.typing)) $(ids.typing).textContent = '';
    } catch (x: any) { toast(x.message, 'err'); } finally { if ($(ids.send)) btn.disabled = false; }
    void me;
  };
} });

// ---------- Lab results (canvas) ----------
addRoute({ path: '/patient/labs', roles: [...P], title: 'nav.labs', nav: nav('lab'), render: (el) => {
  const ids = R('wrap'); el.innerHTML = `<div id="${ids.wrap}"></div>`;
  const labSkel = `<div class="${cx('card pad stack')}" aria-busy="true" aria-label="Loading lab results" data-testid="lab-skeleton">${skel(22, '40%')}<div class="${cx('row')}">${skel(34, '110px')}${skel(34, '110px')}${skel(34, '110px')}</div>${skel(240)}${skel(36)}${skel(36)}${skel(36)}</div>`;
  load($(ids.wrap), () => api('GET', '/labs'), (d) => {
    const c = R('tabs', 'canvas', 'table', 'csv', 'title'); let cur = 0;
    $(ids.wrap).innerHTML = `<div class="${cx('card')}"><div class="${cx('cardhead')}"><h3 id="${c.title}">${t('labs.title')}</h3><button class="${cx('btn sm')}" id="${c.csv}">${t('common.export')}</button></div><div class="${cx('pad')}">
      <div class="${cx('tabs')}" role="tablist" id="${c.tabs}">${d.tests.map((x: any, i: number) => `<button role="tab" aria-selected="${i === 0}" data-i="${i}">${esc(x.test)}</button>`).join('')}</div>
      <canvas class="${cx('chart')}" id="${c.canvas}" data-testid="lab-chart"></canvas><p class="${cx('muted small')}">Green band = reference range. Hover the chart to see values.</p><div id="${c.table}" class="${cx('tablewrap')}"></div></div></div>`;
    const draw = () => { const x = d.tests[cur]; lineChart($(c.canvas) as HTMLCanvasElement, [{ label: x.test, color: '#0e7c86', values: x.results.map((r: any) => r.value) }], x.results.map((r: any) => r.date.slice(5)), { band: [x.low, x.high], unit: x.unit });
      $(c.table).innerHTML = `<table class="${cx('table')}"><thead><tr><th>Date</th><th>Result</th><th>Reference</th><th>Flag</th></tr></thead><tbody>${[...x.results].reverse().map((r: any) => `<tr><td>${fmtDate(r.date)}</td><td><b>${r.value}</b> ${esc(r.unit)}</td><td>${r.low}–${r.high} ${esc(r.unit)}</td><td>${r.flag ? badge(r.flag) : '<span class="' + cx('muted') + '">Normal</span>'}</td></tr>`).join('')}</tbody></table>`; };
    $(c.tabs).querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => { cur = +b.dataset.i!; $(c.tabs).querySelectorAll('button').forEach((y) => y.setAttribute('aria-selected', String(y === b))); draw(); }));
    $(c.csv).onclick = () => downloadCsv(`parimipractice-lab-results-${new Date().toISOString().slice(0, 10)}.csv`, d.tests.flatMap((x: any) => x.results.map((r: any) => ({ test: x.test, date: r.date, value: r.value, unit: r.unit, low: r.low, high: r.high, flag: r.flag }))));
    requestAnimationFrame(draw); const onR = () => draw(); window.addEventListener('resize', onR); onLeave(() => window.removeEventListener('resize', onR));
  }, labSkel);
} });

// ---------- Medications ----------
addRoute({ path: '/patient/meds', roles: [...P], title: 'nav.meds', nav: nav('pill'), render: (el) => {
  const ids = R('list'); el.innerHTML = `<div class="${cx('stack')}"><div class="${cx('alert info')}">Refills go to your preferred pharmacy: <b>ParimiPractice Pharmacy – San Jose</b>.</div><div class="${cx('grid g2')}" id="${ids.list}"></div></div>`;
  { const ph = document.createElement('div'); $(ids.list).before(ph); pharmacyConnect(ph); }
  const draw = () => load($(ids.list), () => api('GET', '/prescriptions'), (d) => {
    $(ids.list).innerHTML = d.items.map((r: any) => `<article class="${cx('card pad stack')}" data-rx="${r.id}" aria-label="${esc(r.drug)}"><div class="${cx('row spread')}"><h3>${esc(r.drug)}</h3>${badge(r.status)}</div><div>${esc(r.sig)}</div><div class="${cx('muted small')}">Qty ${r.quantity} · ${r.refills} refill${r.refills === 1 ? '' : 's'} left · Prescribed by ${esc(r.prescriber || 'ParimiPractice provider')} · ${fmtDate(r.created_at)}</div>
      ${r.status === 'Active' ? `<div><button class="${cx('btn primary sm')}" data-refill="${r.id}">${r.refills > 0 ? t('meds.refill') : 'Request renewal'}</button></div>` : ''}</article>`).join('');
    $(ids.list).querySelectorAll<HTMLButtonElement>('[data-refill]').forEach((b) => (b.onclick = async () => {
      const r = d.items.find((x: any) => x.id === b.dataset.refill);
      if (!confirm(`Send a ${r.refills > 0 ? 'refill' : 'renewal'} request for ${r.drug}?`)) return;
      b.disabled = true; b.innerHTML = `<span class="${cx('spinner')}"></span> Sending…`;
      try { const res = await api('POST', `/prescriptions/${r.id}/refill`); toast(res.message); draw(); } catch (e: any) { toast(e.message, 'err'); b.disabled = false; b.textContent = t('meds.refill'); }
    }));
  }, `<div>${skel(150)}</div><div>${skel(150)}</div>`);
  draw();
} });

// ---------- Insurance card upload ----------
addRoute({ path: '/patient/insurance', roles: [...P], title: 'nav.insurance', nav: nav('card', 'nav.sec.account'), render: (el) => {
  const ids = R('front', 'back', 'list', 'elig', 'eligOut');
  const zone = (side: 'front' | 'back', id: string) => { const inp = rid2(); return `<section class="${cx('card pad stack')}" aria-label="Card ${side}"><h3>Card ${side}</h3>
    <div class="${cx('drop')}" id="${id}" data-side="${side}"><p style="margin:0 0 8px"><b>Drag and drop</b> an image here, or</p>
    <label class="${cx('btn')}" for="${inp}">Choose file</label><input id="${inp}" type="file" accept="image/png,image/jpeg,application/pdf" style="position:absolute;width:1px;height:1px;opacity:0;overflow:hidden" aria-label="Upload card ${side}">
    <p class="${cx('muted small')}" style="margin:8px 0 0">PNG, JPG or PDF · max 5 MB</p><div data-preview></div></div></section>`; };
  el.innerHTML = `<div class="${cx('stack')}"><div class="${cx('card pad')}"><h2>${t('ins.title')}</h2><p class="${cx('muted')}" style="margin:6px 0 0">Plan on file: <b>Pioneer Health Plan</b> · Member ID M48213377 (fictional). Upload both sides so the front desk can verify coverage.</p><div data-copy-member style="margin-top:8px"></div>
      <div class="${cx('row')}" style="margin-top:12px;align-items:center"><button type="button" class="${cx('btn')}" id="${ids.elig}">Check eligibility</button><div id="${ids.eligOut}" role="status" aria-live="polite" aria-label="Eligibility result"></div></div></div>
    <div class="${cx('grid g2')}">${zone('front', ids.front)}${zone('back', ids.back)}</div>
    <section class="${cx('card')}"><div class="${cx('cardhead')}"><h3>Uploaded</h3></div><div class="${cx('pad')}" id="${ids.list}"></div></section></div>`;
  copyMemberId(el.querySelector('[data-copy-member]') as HTMLElement, 'M48213377');
  $(ids.elig).onclick = async () => {
    const b = $(ids.elig) as HTMLButtonElement; const out = $(ids.eligOut); b.disabled = true; b.setAttribute('aria-busy', 'true');
    out.innerHTML = `<span class="${cx('spinner')}" aria-hidden="true"></span> Checking eligibility…`;
    const still = window.setTimeout(() => { if (out.isConnected && b.disabled) out.innerHTML = `<span class="${cx('spinner')}" aria-hidden="true"></span> Still checking with your insurer…`; }, 3000);
    try { const r = await api('POST', '/insurance/eligibility' + (new URLSearchParams(location.hash.split('?')[1] || '').get('eligibilityMs') ? '?ms=' + new URLSearchParams(location.hash.split('?')[1] || '').get('eligibilityMs') : ''));
      if (!out.isConnected) return; out.innerHTML = `<b class="${cx('ok')}" data-testid="eligibility-result">Eligible · ${esc(r.status)}</b> <span class="${cx('muted small')}">${esc(r.plan)} · Copay ${esc(r.copay)} · Deductible left ${esc(r.deductibleRemaining)}</span>`; }
    catch (e: any) { if (out.isConnected) out.innerHTML = `<span class="${cx('err')}">Eligibility check failed: ${esc(e.message)}</span>`; }
    finally { clearTimeout(still); b.disabled = false; b.removeAttribute('aria-busy'); }
  };
  const list = () => load($(ids.list), () => api('GET', '/insurance-cards'), (d) => { $(ids.list).innerHTML = d.items.length ? `<table class="${cx('table')}"><thead><tr><th>Side</th><th>File</th><th>Size</th><th>Uploaded</th></tr></thead><tbody>${d.items.map((x: any) => `<tr><td>${esc(x.side)}</td><td>${esc(x.filename)}</td><td>${(x.size / 1024).toFixed(1)} KB</td><td>${new Date(x.created_at).toLocaleString()}</td></tr>`).join('')}</tbody></table>` : `<p class="${cx('muted')}">No cards uploaded yet.</p>`; }, skelRows(2, 30));
  [ids.front, ids.back].forEach((zid) => {
    const z = $(zid); const input = z.querySelector('input[type=file]') as HTMLInputElement; const side = z.dataset.side!;
    const handle = async (f: File | undefined) => {
      const pv = z.querySelector('[data-preview]') as HTMLElement; if (!f) return;
      if (!['image/png', 'image/jpeg', 'application/pdf'].includes(f.type)) { pv.innerHTML = `<p class="${cx('err')}" role="alert">“${esc(f.name)}” is not a PNG, JPG or PDF.</p>`; return; }
      if (f.size > 5 * 1024 * 1024) { pv.innerHTML = `<p class="${cx('err')}" role="alert">That file is ${(f.size / 1048576).toFixed(1)} MB. The limit is 5 MB.</p>`; return; }
      pv.innerHTML = `${f.type.startsWith('image/') ? `<img class="${cx('preview')}" alt="Preview of card ${side}" src="${URL.createObjectURL(f)}">` : `<p>📄 ${esc(f.name)}</p>`}<progress max="100" value="0" style="width:100%" aria-label="Upload progress"></progress><p class="${cx('small muted')}" role="status">Uploading…</p>`;
      const prog = pv.querySelector('progress')!; for (let pct = 0; pct <= 100; pct += 10 + Math.random() * 20) { prog.value = pct; await sleep(120 + Math.random() * 200); } prog.value = 100;
      try { const r = await api('POST', '/insurance-cards', { side, filename: f.name, size: f.size, mime: f.type }); pv.querySelector('[role=status]')!.textContent = `✓ ${r.status}`; toast(`Card ${side} uploaded.`); list(); }
      catch (e: any) { pv.querySelector('[role=status]')!.textContent = e.message; }
    };
    input.onchange = () => handle(input.files?.[0]);
    z.ondragover = (e) => { e.preventDefault(); z.classList.add(cx('over')); }; z.ondragleave = () => z.classList.remove(cx('over'));
    z.ondrop = (e) => { e.preventDefault(); z.classList.remove(cx('over')); handle(e.dataTransfer?.files?.[0]); };
  });
  list();
} });
const rid2 = () => 'file-' + Math.random().toString(36).slice(2, 7);

// ---------- Billing (nested iframes) ----------
addRoute({ path: '/patient/billing', roles: [...P], title: 'nav.billing', nav: nav('bill', 'nav.sec.account'), render: (el) => {
  const ids = R('list', 'csv');
  el.innerHTML = `<div class="${cx('card')}"><div class="${cx('cardhead')}"><h3>Statements</h3><button class="${cx('btn sm')}" id="${ids.csv}">${t('common.export')}</button></div><div class="${cx('pad')}" id="${ids.list}"></div></div>`;
  let items: any[] = [];
  const draw = () => load($(ids.list), () => api('GET', '/bills'), (d) => {
    items = d.items; const due = items.filter((b) => b.status !== 'Paid').reduce((s, b) => s + b.amount_cents, 0);
    $(ids.list).innerHTML = `<div class="${cx('row spread mb')}"><div><div class="${cx('muted small')}">Balance due</div><div style="font-size:26px;font-weight:700" data-testid="balance-due">${money(due)}</div></div></div>
      <div class="${cx('tablewrap')}"><table class="${cx('table')}"><thead><tr><th>Service date</th><th>Description</th><th>Amount</th><th>Status</th><th></th></tr></thead><tbody>${items.map((b) => `<tr><td>${fmtDate(b.service_date)}</td><td>${esc(b.description)}<div class="${cx('muted small')}">${b.id}</div></td><td><b>${money(b.amount_cents)}</b></td><td>${badge(b.status)}${b.payment_ref ? `<div class="${cx('muted small')}">Receipt ${esc(b.payment_ref)}</div>` : ''}</td><td>${b.status !== 'Paid' ? `<button class="${cx('btn sm primary')}" data-pay="${b.id}">${t('bill.pay')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
    $(ids.list).querySelectorAll<HTMLButtonElement>('[data-pay]').forEach((btn) => (btn.onclick = () => payModal(items.find((x) => x.id === btn.dataset.pay), draw)));
  });
  $(ids.csv).onclick = () => downloadCsv('parimipractice-statements.csv', items.map((b) => ({ id: b.id, service_date: b.service_date, description: b.description, amount: (b.amount_cents / 100).toFixed(2), status: b.status, receipt: b.payment_ref ?? '' })));
  draw();
} });

function payModal(bill: any, after: () => void) {
  const m = overlay('modal', `Pay ${money(bill.amount_cents)} · ${bill.description}`, `<iframe class="${cx('iframe')}" title="Checkout" src="/frames/checkout.html?bill=${encodeURIComponent(bill.id)}&amount=${bill.amount_cents}&desc=${encodeURIComponent(bill.description)}"></iframe><p class="${cx('muted small')}" style="margin:0">Payments are simulated. Test card 4242 4242 4242 4242 succeeds; 4000 0000 0000 0002 is declined; 4000 0000 0000 3220 asks for 3-D Secure.</p>`);
  m.el.dataset.overlay = '1';
  const onMsg = async (e: MessageEvent) => {
    if (e.origin !== location.origin || e.data?.type !== 'parimipractice:checkout-complete' || e.data.billId !== bill.id) return;
    window.removeEventListener('message', onMsg);
    try { const r = await api('POST', `/bills/${bill.id}/pay`, { paymentToken: e.data.token }); m.close(); toast(`Payment received. Receipt ${r.receipt}`); after(); }
    catch (x: any) { toast(x.message, 'err'); }
  };
  window.addEventListener('message', onMsg);
}

// ---------- Settings (nested shadow DOM) ----------
addRoute({ path: '/settings', roles: 'any', title: 'nav.settings', nav: { section: 'nav.sec.account', icon: 'gear' }, render: (el) => {
  const u = session.user!; const ids = R('prefs', 'pinStatus', 'pinSave', 'pin');
  el.innerHTML = `<div class="${cx('grid g2')}"><div class="${cx('stack')}"><section class="${cx('card pad stack')}"><h3>Profile</h3><div><b>${esc(u.name)}</b><div class="${cx('muted')}">${esc(u.email)} · ${t('role.' + u.role)}</div></div><p class="${cx('muted small')}" style="margin:0">Profile changes are handled by your clinic (fictional).</p></section>
    <cx-preferences id="${ids.prefs}"></cx-preferences></div>
    ${u.role === 'doctor' || u.role === 'nurse' ? `<section class="${cx('card pad stack')}"><h3>E-signature PIN</h3><p class="${cx('muted')}" style="margin:0">Used to sign prescriptions. This field lives in a closed shadow root.</p>
      <cx-sign-pin id="${ids.pin}"></cx-sign-pin><div class="${cx('row')}"><button class="${cx('btn primary')}" id="${ids.pinSave}">Save PIN</button><span id="${ids.pinStatus}" role="status" class="${cx('small')}"></span></div></section>` : `<section class="${cx('card pad stack')}"><h3>Security</h3><p class="${cx('muted')}" style="margin:0">Two-step verification by email is <b>on</b> for every sign-in.</p></section>`}</div>`;
  $(ids.prefs).addEventListener('saved', () => toast('Notification preferences saved.'));
  if ($(ids.pinSave)) $(ids.pinSave).onclick = () => { const v = ($(ids.pin) as any).value as string; $(ids.pinStatus).textContent = v.length === 4 ? '✓ PIN updated' : 'PIN must be 4 digits'; };
} });
