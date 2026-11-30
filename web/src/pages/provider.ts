// Clinician + front-desk workspace: schedule kanban, virtual patient grid, patient chart.
import { cx, esc, $, R, api, session, toast, load, skel, skelRows, badge, fmtDate, fmtTime, ageOf, downloadCsv, overlay } from '../core';
import { t } from '../i18n';
import { bpCard } from './bp';
import { addRoute, onLeave } from '../app';

const STAFF = ['doctor', 'nurse', 'frontdesk'] as const;
const COLS: [string, string][] = [['booked', 'Booked'], ['checked-in', 'Checked in'], ['in-room', 'In room'], ['done', 'Done']];

addRoute({ path: '/provider/schedule', roles: [...STAFF], title: 'nav.schedule', nav: { section: 'nav.sec.clinical', icon: 'board' }, render: (el) => {
  const ids = R('board', 'meta', 'refresh');
  el.innerHTML = `<div class="${cx('stack')}"><div class="${cx('row spread')}"><div id="${ids.meta}" class="${cx('muted')}">${skel(18, '320px')}</div><div class="${cx('row')}"><span class="${cx('live')}">Live</span><button class="${cx('btn sm')}" id="${ids.refresh}">Refresh</button></div></div>
    <p class="${cx('muted small')}" style="margin:0">Drag a patient card to move them through the visit. ${session.user!.role === 'frontdesk' ? 'Front desk can check patients in; clinical moves are blocked by the server.' : ''}</p><div id="${ids.board}"></div></div>`;
  let items: any[] = []; let dragId = '';
  const paint = () => {
    $(ids.board).innerHTML = `<div class="${cx('board')}">${COLS.map(([k, l]) => { const list = items.filter((a) => a.status === k); return `<section class="${cx('col')}" data-col="${k}" aria-label="${l}"><div class="${cx('colhead')}"><span>${l}</span><span class="${cx('badge')}" data-count>${list.length}</span></div>
      ${list.map((a) => `<article class="${cx('kcard')}" draggable="true" data-id="${a.id}" aria-label="${esc(a.patient_name)}, ${fmtTime(a.start)}"><div class="${cx('row spread')}"><b>${esc(a.patient_name)}</b><span class="${cx('small muted')}">${fmtTime(a.start)}</span></div><div class="${cx('small')}">${esc(a.reason)}</div>
        <div class="${cx('row')}" style="margin-top:6px"><span class="${cx('badge ' + (a.type === 'Virtual' ? 'b-blue' : ''))}">${a.type}</span><span class="${cx('small muted')}">${esc(a.mrn)}</span>${JSON.parse(a.allergies || '[]').length ? `<span class="${cx('badge b-red')}" title="Allergies">⚠ Allergy</span>` : ''}</div>
        <a class="${cx('small')}" href="#/provider/chart/${a.patient_id}">Open chart</a></article>`).join('') || `<p class="${cx('muted small')}" style="text-align:center">Drop here</p>`}</section>`; }).join('')}</div>`;
    $(ids.board).querySelectorAll<HTMLElement>('[draggable]').forEach((c) => {
      c.ondragstart = (e) => { dragId = c.dataset.id!; e.dataTransfer!.setData('text/plain', dragId); e.dataTransfer!.effectAllowed = 'move'; c.classList.add(cx('dragging')); };
      c.ondragend = () => c.classList.remove(cx('dragging'));
    });
    $(ids.board).querySelectorAll<HTMLElement>('[data-col]').forEach((col) => {
      col.ondragover = (e) => { e.preventDefault(); col.classList.add(cx('over')); };
      col.ondragleave = () => col.classList.remove(cx('over'));
      col.ondrop = async (e) => {
        e.preventDefault(); col.classList.remove(cx('over')); const id = e.dataTransfer!.getData('text/plain') || dragId; const a = items.find((x) => x.id === id); const to = col.dataset.col!;
        if (!a || a.status === to) return; const from = a.status; a.status = to; paint();
        try { await api('PATCH', `/appointments/${id}`, { status: to }); toast(`${a.patient_name} → ${COLS.find((c) => c[0] === to)![1]}`); }
        catch (x: any) { a.status = from; paint(); toast(`Move reverted: ${x.message}`, 'err'); }
      };
    });
  };
  const fetchIt = (quiet = false) => quiet ? api('GET', '/schedule').then((d) => { items = d.items; paint(); }).catch(() => {}) : load($(ids.board), () => api('GET', '/schedule'), (d) => {
    items = d.items; $(ids.meta).innerHTML = `<b>${esc(d.provider.name)}, ${esc(d.provider.title)}</b> · ${esc(d.provider.specialty)} · ${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })} · ${items.length} patients`; paint();
  }, `<div class="${cx('board')}">${COLS.map(() => `<div class="${cx('col')}">${skel(70)}${skel(70)}${skel(70)}</div>`).join('')}</div>`);
  $(ids.refresh).onclick = () => fetchIt();
  fetchIt(); const iv = setInterval(() => fetchIt(true), 20000); onLeave(() => clearInterval(iv));
} });

// ---------- Virtual-scroll patient grid ----------
const GCOLS: [string, string][] = [['mrn', 'MRN'], ['name', 'Name'], ['dob', 'DOB'], ['sex', 'Sex'], ['city', 'City'], ['state', 'State'], ['insurer', 'Insurance'], ['risk', 'Risk'], ['last_visit', 'Last visit'], ['pcp', 'PCP']];
addRoute({ path: '/provider/patients', roles: ['doctor', 'nurse', 'frontdesk', 'admin'], title: 'nav.patients', nav: { section: 'nav.sec.clinical', icon: 'users' }, render: (el) => {
  const ids = R('q', 'risk', 'state', 'count', 'grid', 'csv');
  el.innerHTML = `<div class="${cx('stack')}"><div class="${cx('card pad')}"><div class="${cx('row')}" style="align-items:flex-end;gap:14px">
      <div class="${cx('field')}" style="flex:2;min-width:220px"><label for="${ids.q}">Search patients</label><input class="${cx('input')}" id="${ids.q}" type="search" placeholder="Name, MRN or city"></div>
      <div class="${cx('field')}"><label for="${ids.risk}">Risk</label><select class="${cx('select')}" id="${ids.risk}"><option value="">Any</option><option>High</option><option>Moderate</option><option>Low</option></select></div>
      <div class="${cx('field')}"><label for="${ids.state}">State</label><select class="${cx('select')}" id="${ids.state}"><option value="">All</option>${['AZ', 'CA', 'CO', 'FL', 'GA', 'IL', 'MA', 'NC', 'NY', 'OH', 'TX', 'WA'].map((s) => `<option>${s}</option>`).join('')}</select></div>
      <button class="${cx('btn')}" id="${ids.csv}">${t('common.export')}</button></div></div>
    <div class="${cx('row spread')}"><span id="${ids.count}" class="${cx('muted')}" aria-live="polite"></span><span class="${cx('muted small')}">Click a column to sort · Enter opens a chart</span></div><div id="${ids.grid}"></div></div>`;
  let all: any[] = [], view: any[] = []; let sortKey = 'mrn', dir = 1;
  const H = 40;
  const build = () => {
    $(ids.grid).innerHTML = `<div class="${cx('vgrid')}" role="grid" aria-label="Patients" aria-rowcount="${view.length + 1}" aria-colcount="${GCOLS.length}">
      <div class="${cx('vhead')}" role="row" aria-rowindex="1">${GCOLS.map(([k, l]) => `<div role="columnheader" aria-sort="${k === sortKey ? (dir > 0 ? 'ascending' : 'descending') : 'none'}"><button data-k="${k}">${l}${k === sortKey ? (dir > 0 ? ' ▲' : ' ▼') : ''}</button></div>`).join('')}</div>
      <div class="${cx('vbody')}" tabindex="0" aria-label="Patient rows, scrollable"><div style="height:${view.length * H}px;position:relative" data-spacer></div></div></div>`;
    const body = $(ids.grid).querySelector('.' + cx('vbody').split(' ')[0]) as HTMLElement; const spacer = body.querySelector('[data-spacer]') as HTMLElement;
    const renderRows = () => {
      const first = Math.max(0, Math.floor(body.scrollTop / H) - 3), last = Math.min(view.length, first + Math.ceil(body.clientHeight / H) + 6);
      spacer.innerHTML = view.slice(first, last).map((p, i) => `<div class="${cx('vrow')}" role="row" tabindex="-1" aria-rowindex="${first + i + 2}" data-id="${p.id}" style="top:${(first + i) * H}px">
        <div role="gridcell">${esc(p.mrn)}</div><div role="gridcell"><b>${esc(p.last_name)}, ${esc(p.first_name)}</b></div><div role="gridcell">${esc(p.dob)}</div><div role="gridcell">${esc(p.sex)}</div><div role="gridcell">${esc(p.city)}</div><div role="gridcell">${esc(p.state)}</div><div role="gridcell">${esc(p.insurer)}</div><div role="gridcell">${badge(p.risk)}</div><div role="gridcell">${esc(p.last_visit)}</div><div role="gridcell">${esc(p.pcp ?? '')}</div></div>`).join('');
    };
    body.onscroll = renderRows; renderRows();
    spacer.onclick = (e) => { const r = (e.target as HTMLElement).closest('[data-id]') as HTMLElement; if (r) location.hash = `#/provider/chart/${r.dataset.id}`; };
    spacer.onkeydown = (e) => { const r = (e.target as HTMLElement).closest('[data-id]') as HTMLElement; if (r && e.key === 'Enter') location.hash = `#/provider/chart/${r.dataset.id}`; };
    $(ids.grid).querySelectorAll<HTMLButtonElement>('button[data-k]').forEach((b) => (b.onclick = () => { if (sortKey === b.dataset.k) dir = -dir; else { sortKey = b.dataset.k!; dir = 1; } apply(); }));
  };
  const apply = () => {
    const q = ($(ids.q) as HTMLInputElement).value.trim().toLowerCase(); const risk = ($(ids.risk) as HTMLSelectElement).value; const st = ($(ids.state) as HTMLSelectElement).value;
    view = all.filter((p) => (!q || `${p.first_name} ${p.last_name} ${p.mrn} ${p.city}`.toLowerCase().includes(q)) && (!risk || p.risk === risk) && (!st || p.state === st));
    const key = (p: any) => (sortKey === 'name' ? `${p.last_name} ${p.first_name}` : p[sortKey] ?? '');
    view.sort((a, b) => String(key(a)).localeCompare(String(key(b)), 'en', { numeric: true }) * dir);
    $(ids.count).textContent = `Showing ${view.length.toLocaleString()} of ${all.length.toLocaleString()} patients`; build();
  };
  load($(ids.grid), () => api('GET', '/patients'), (d) => { all = d.items; apply(); }, skelRows(8, 36));
  let deb = 0; $(ids.q).oninput = () => { clearTimeout(deb); deb = window.setTimeout(apply, 250); };
  $(ids.risk).onchange = apply; $(ids.state).onchange = apply;
  $(ids.csv).onclick = () => downloadCsv(`parimipractice-patients-${new Date().toISOString().slice(0, 10)}.csv`, view.map((p) => ({ mrn: p.mrn, last_name: p.last_name, first_name: p.first_name, dob: p.dob, sex: p.sex, city: p.city, state: p.state, insurer: p.insurer, risk: p.risk, last_visit: p.last_visit, pcp: p.pcp })));
} });

// ---------- Patient chart ----------
addRoute({ path: '/provider/chart/:id', roles: ['doctor', 'nurse', 'frontdesk', 'admin'], title: 'Patient chart', render: (el, { id }) => {
  const ids = R('head', 'tabs', 'panel'); const role = session.user!.role;
  el.innerHTML = `<div class="${cx('stack')}"><a href="#/provider/patients" class="${cx('small')}">← Patient list</a><section class="${cx('card pad')}" id="${ids.head}">${skel(60)}</section>
    <section class="${cx('card pad')}"><div class="${cx('tabs')}" role="tablist" id="${ids.tabs}"></div><div id="${ids.panel}" role="tabpanel"></div></section></div>`;
  load($(ids.head), () => api('GET', `/patients/${id}`), (p) => {
    document.title = `${p.first_name} ${p.last_name} · ParimiPractice`;
    $(ids.head).innerHTML = `<div class="${cx('row spread')}"><div><h2 style="font-size:20px">${esc(p.first_name)} ${esc(p.last_name)}</h2><div class="${cx('muted')}">${esc(p.mrn)} · ${ageOf(p.dob)} y · ${p.sex === 'F' ? 'Female' : p.sex === 'M' ? 'Male' : 'Unspecified'} · DOB ${esc(p.dob)} · ${esc(p.city)}, ${esc(p.state)}</div>
      <div class="${cx('muted small')}">${esc(p.insurer)} · Member ${esc(p.member_id || '—')} · PCP ${esc(p.pcp || '—')}</div></div><div class="${cx('row')}">${badge(p.risk)}${p.allergies?.length ? `<span class="${cx('badge b-red')}">⚠ ${p.allergies.map(esc).join(', ')}</span>` : ''}</div></div>`;
    if (p.restricted) { $(ids.tabs).innerHTML = ''; $(ids.panel).innerHTML = `<div class="${cx('alert info')}" role="alert">Front desk sees demographics only. Clinical details are restricted to care-team roles.</div>`; return; }
    const tabs: [string, string][] = [['overview', t('chart.overview')], ['notes', t('chart.notes')], ['rx', t('chart.rx')], ['labs', t('chart.laborders')], ['ref', t('chart.referrals')]];
    $(ids.tabs).innerHTML = tabs.map(([k, l], i) => `<button role="tab" aria-selected="${i === 0}" data-k="${k}">${l}</button>`).join('');
    const show = (k: string) => { $(ids.tabs).querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String((b as HTMLElement).dataset.k === k))); ({ overview, notes, rx, labs, ref } as any)[k]($(ids.panel), p, role); };
    $(ids.tabs).querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => show(b.dataset.k!)));
    show('overview');
  }, skel(60));
} });

function overview(el: HTMLElement, p: any) {
  el.innerHTML = `<div class="${cx('grid g2')}"><cx-vitals></cx-vitals><div class="${cx('stack')}"><cx-allergy-list></cx-allergy-list><cx-med-list></cx-med-list></div></div>`;
  (el.querySelector('cx-vitals') as any).data = p.vitals; (el.querySelector('cx-allergy-list') as any).items = p.allergies; (el.querySelector('cx-med-list') as any).items = p.meds;
  const bp = document.createElement('div'); bp.style.marginTop = '14px'; el.appendChild(bp); bpCard(bp, p.id);
}
function notes(el: HTMLElement, p: any, role: string) {
  const ids = R('form', 'kind', 'body', 'list', 'save');
  el.innerHTML = `<div class="${cx('grid g2')}"><form id="${ids.form}" class="${cx('stack')}"><div class="${cx('field')}"><label for="${ids.kind}">Note type</label><select class="${cx('select')}" id="${ids.kind}"><option>Progress note</option><option>SOAP note</option><option>Nursing note</option><option>Phone encounter</option></select></div>
    <div class="${cx('field')}"><label for="${ids.body}">Note</label><textarea class="${cx('textarea')}" id="${ids.body}" style="min-height:180px" placeholder="S: …&#10;O: …&#10;A: …&#10;P: …"></textarea></div><button class="${cx('btn primary')}" id="${ids.save}" ${role === 'admin' ? 'disabled' : ''}>Sign and save note</button></form><div id="${ids.list}"></div></div>`;
  const list = () => load($(ids.list), () => api('GET', `/patients/${p.id}/notes`), (d) => { $(ids.list).innerHTML = d.items.length ? d.items.map((n: any) => `<article class="${cx('card pad')}" style="margin-bottom:10px"><div class="${cx('row spread')}"><b>${esc(n.kind)}</b><span class="${cx('muted small')}">${new Date(n.created_at).toLocaleString()}</span></div><div class="${cx('muted small')}">${esc(n.author)}</div><p style="white-space:pre-wrap;margin:8px 0 0">${esc(n.body)}</p></article>`).join('') : `<p class="${cx('muted')}">No notes yet for this patient.</p>`; });
  $(ids.form).onsubmit = async (e) => { e.preventDefault(); try { await api('POST', `/patients/${p.id}/notes`, { kind: ($(ids.kind) as HTMLSelectElement).value, body: ($(ids.body) as HTMLTextAreaElement).value }); ($(ids.body) as HTMLTextAreaElement).value = ''; toast('Note signed and saved.'); list(); } catch (x: any) { toast(x.message, 'err'); } };
  list();
}
function rx(el: HTMLElement, p: any, role: string) {
  const ids = R('form', 'drug', 'lb', 'sig', 'qty', 'ref', 'pin', 'send', 'list', 'err');
  el.innerHTML = `<div class="${cx('grid g2')}"><form id="${ids.form}" class="${cx('stack')}" autocomplete="off">${role !== 'doctor' ? `<div class="${cx('alert info')}">Only prescribers (doctor role) can send prescriptions. The server will refuse this form for your role.</div>` : ''}
    <div class="${cx('field combo')}"><label for="${ids.drug}">Medication</label><input class="${cx('input')}" id="${ids.drug}" role="combobox" aria-expanded="false" aria-controls="${ids.lb}" aria-autocomplete="list" placeholder="Start typing, e.g. amox"><div id="${ids.lb}" role="listbox" class="${cx('listbox')}" hidden></div></div>
    <div class="${cx('field')}"><label for="${ids.sig}">Directions (sig)</label><input class="${cx('input')}" id="${ids.sig}" placeholder="1 tablet by mouth daily"></div>
    <div class="${cx('grid g2')}"><div class="${cx('field')}"><label for="${ids.qty}">Quantity</label><input class="${cx('input')}" id="${ids.qty}" type="number" min="1" value="30"></div><div class="${cx('field')}"><label for="${ids.ref}">Refills</label><input class="${cx('input')}" id="${ids.ref}" type="number" min="0" max="11" value="0"></div></div>
    <div class="${cx('field')}"><span class="${cx('lbl')}">E-signature PIN (any 4 digits)</span><cx-sign-pin id="${ids.pin}" aria-label="E-signature PIN"></cx-sign-pin></div>
    <div id="${ids.err}" role="alert"></div><button class="${cx('btn primary')}" id="${ids.send}" type="submit">Send to pharmacy</button></form><div id="${ids.list}"></div></div>`;
  let drugs: string[] = []; const drugsP = api('GET', '/formulary').then((d) => (drugs = d.drugs)).catch(() => []);
  const input = $(ids.drug) as HTMLInputElement; const lb = $(ids.lb);
  input.oninput = async () => { if (!drugs.length) await drugsP; const q = input.value.toLowerCase(); const m = drugs.filter((d) => d.toLowerCase().includes(q)).slice(0, 8); lb.hidden = !q || !m.length; input.setAttribute('aria-expanded', String(!lb.hidden)); lb.innerHTML = m.map((d) => `<div role="option" aria-selected="false" tabindex="-1">${esc(d)}</div>`).join(''); lb.querySelectorAll<HTMLElement>('[role=option]').forEach((o) => (o.onmousedown = (e) => { e.preventDefault(); input.value = o.textContent!; lb.hidden = true; input.setAttribute('aria-expanded', 'false'); })); };
  input.onblur = () => setTimeout(() => { lb.hidden = true; input.setAttribute('aria-expanded', 'false'); }, 150);
  const list = () => load($(ids.list), () => api('GET', `/prescriptions?patientId=${p.id}`), (d) => { $(ids.list).innerHTML = `<h3 style="margin-bottom:8px">Prescriptions</h3>` + (d.items.length ? `<table class="${cx('table')}"><tbody>${d.items.map((r: any) => `<tr><td><b>${esc(r.drug)}</b><div class="${cx('muted small')}">${esc(r.sig)}</div></td><td>${badge(r.status)}</td><td class="${cx('small muted')}">${fmtDate(r.created_at)}</td></tr>`).join('')}</tbody></table>` : `<p class="${cx('muted')}">No prescriptions on file.</p>`); });
  const send = async (override = false) => {
    const body = { patientId: p.id, drug: input.value, sig: ($(ids.sig) as HTMLInputElement).value, quantity: +($(ids.qty) as HTMLInputElement).value, refills: +($(ids.ref) as HTMLInputElement).value, signaturePin: ($(ids.pin) as any).value, overrideAllergy: override };
    try { const r = await api('POST', '/prescriptions', body); toast(`Sent: ${r.drug} to ${r.pharmacy}`); $(ids.err).innerHTML = ''; list(); }
    catch (x: any) {
      if (x.code === 'allergy_conflict') { const b2 = R('ov'); $(ids.err).innerHTML = `<div class="${cx('alert')}"><div><b>Allergy alert</b> — ${esc(x.message)}<div style="margin-top:8px"><button type="button" class="${cx('btn sm danger')}" id="${b2.ov}">Override and send</button></div></div></div>`; $(b2.ov).onclick = () => { if (confirm('Override the penicillin allergy alert and send anyway? This is recorded in the audit log.')) send(true); }; }
      else $(ids.err).innerHTML = `<p class="${cx('err')}">${esc(x.message)}</p>`;
    }
  };
  $(ids.form).onsubmit = (e) => { e.preventDefault(); if (!input.value) { $(ids.err).innerHTML = `<p class="${cx('err')}">Choose a medication.</p>`; return; } if (confirm(`Send ${input.value} for ${p.first_name} ${p.last_name} to ParimiPractice Pharmacy – San Jose?`)) send(); };
  list();
}
function labs(el: HTMLElement, p: any) {
  const ids = R('form', 'panel', 'list');
  el.innerHTML = `<div class="${cx('grid g2')}"><form id="${ids.form}" class="${cx('stack')}"><div class="${cx('field')}"><label for="${ids.panel}">Panel</label><select class="${cx('select')}" id="${ids.panel}"><option>Comprehensive metabolic panel</option><option>Lipid panel</option><option>Hemoglobin A1c</option><option>CBC with differential</option><option>TSH</option><option>Urinalysis</option></select></div>
    <fieldset style="border:0;padding:0;margin:0"><legend class="${cx('lbl')}">Priority</legend><label><input type="radio" name="prio" value="Routine" checked> Routine</label> <label><input type="radio" name="prio" value="Stat"> Stat</label></fieldset>
    <button class="${cx('btn primary')}">Place lab order</button></form><div id="${ids.list}"></div></div>`;
  const list = () => load($(ids.list), () => api('GET', `/lab-orders?patientId=${p.id}`), (d) => { $(ids.list).innerHTML = `<h3 style="margin-bottom:8px">Orders</h3>` + (d.items.length ? `<table class="${cx('table')}"><tbody>${d.items.map((o: any) => `<tr><td><b>${esc(o.panel)}</b></td><td>${esc(o.priority)}</td><td>${badge(o.status)}</td></tr>`).join('')}</tbody></table>` : `<p class="${cx('muted')}">No lab orders yet.</p>`); });
  $(ids.form).onsubmit = async (e) => { e.preventDefault(); try { await api('POST', '/lab-orders', { patientId: p.id, panel: ($(ids.panel) as HTMLSelectElement).value, priority: (el.querySelector('input[name=prio]:checked') as HTMLInputElement).value }); toast('Lab order placed.'); list(); } catch (x: any) { toast(x.message, 'err'); } };
  list();
}
function ref(el: HTMLElement, p: any) {
  const ids = R('form', 'hosp', 'spec', 'urg', 'reason', 'list');
  el.innerHTML = `<div class="${cx('grid g2')}"><form id="${ids.form}" class="${cx('stack')}"><div class="${cx('field')}"><label for="${ids.hosp}">Network hospital</label><select class="${cx('select')}" id="${ids.hosp}"><option value="">Loading hospitals…</option></select></div>
    <div class="${cx('field')}"><label for="${ids.spec}">Specialty</label><select class="${cx('select')}" id="${ids.spec}">${['Cardiology', 'Orthopedics', 'Neurology', 'Endocrinology', 'Dermatology', 'Behavioral Health'].map((s) => `<option>${s}</option>`).join('')}</select></div>
    <div class="${cx('field')}"><label for="${ids.urg}">Urgency</label><select class="${cx('select')}" id="${ids.urg}"><option>Routine</option><option>Urgent</option></select></div>
    <div class="${cx('field')}"><label for="${ids.reason}">Reason</label><textarea class="${cx('textarea')}" id="${ids.reason}"></textarea></div><button class="${cx('btn primary')}">Send referral</button></form><div id="${ids.list}"></div></div>`;
  api('GET', '/clinics?type=' + encodeURIComponent('Network hospital')).then((d) => { const s = $(ids.hosp) as HTMLSelectElement; if (s) s.innerHTML = `<option value="">Choose a hospital</option>` + d.items.filter((c: any) => c.active).map((c: any) => `<option value="${c.id}">${esc(c.name)} · ${esc(c.city)}, ${esc(c.state)}</option>`).join(''); }).catch((e) => { const s = $(ids.hosp) as HTMLSelectElement; if (s) s.innerHTML = `<option value="">Could not load (${e.status || 'network'})</option>`; });
  const list = () => load($(ids.list), () => api('GET', `/referrals?patientId=${p.id}`), (d) => { $(ids.list).innerHTML = `<h3 style="margin-bottom:8px">Referrals</h3>` + (d.items.length ? `<table class="${cx('table')}"><tbody>${d.items.map((r: any) => `<tr><td><b>${esc(r.specialty)}</b><div class="${cx('muted small')}">${esc(r.hospital)}</div></td><td>${esc(r.urgency)}</td><td>${badge(r.status)}</td></tr>`).join('')}</tbody></table>` : `<p class="${cx('muted')}">No referrals yet.</p>`); });
  $(ids.form).onsubmit = async (e) => { e.preventDefault(); try { const r = await api('POST', '/referrals', { patientId: p.id, hospitalId: ($(ids.hosp) as HTMLSelectElement).value, specialty: ($(ids.spec) as HTMLSelectElement).value, urgency: ($(ids.urg) as HTMLSelectElement).value, reason: ($(ids.reason) as HTMLTextAreaElement).value }); toast(`Referral sent to ${r.hospital}.`); list(); } catch (x: any) { toast(x.message, 'err'); } };
  list();
}
void overlay;
