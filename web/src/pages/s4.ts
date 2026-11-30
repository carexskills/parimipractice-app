// Section 4 pages: design system (open shadow components), e-consent (closed shadow widget), vitals chart (canvas + data layer),
// and the provider day planner (pointer-event drag, HTML5 drag, hover menu, keyboard moves, persisted + patient notified).
import { cx, esc, $, R, api, session, toast, load, fmtDate } from '../core';
import { addRoute } from '../app';
import { bpCard } from './bp';

const STAFF = ['doctor', 'nurse', 'frontdesk', 'admin'] as const;
const hashParams = () => new URLSearchParams(location.hash.split('?')[1] || '');
const label12 = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

// ---------- Design system ----------
addRoute({ path: '/design-system', roles: 'any', title: 'Design system', nav: { section: 'nav.sec.training', icon: 'list' }, render: (el) => {
  const ids = R('open', 'dlg', 'sel', 'last');
  el.innerHTML = `<div class="${cx('stack')}">
    <p class="${cx('muted')}">ParimiPractice UI components. Each one renders inside an <b>open</b> shadow root, so role locators reach in; the e-consent signature and the e-prescribe PIN use <b>closed</b> roots.</p>
    <section class="${cx('card pad stack')}" aria-labelledby="${ids.open}h"><h2 id="${ids.open}h">Buttons</h2>
      <div class="${cx('row')}" data-testid="ds-buttons"><cx-button variant="primary" data-action="Draft saved">Save draft</cx-button><cx-button variant="secondary" data-action="Preview opened">Preview</cx-button><cx-button variant="danger" data-action="Draft deleted">Delete draft</cx-button><cx-button variant="secondary" disabled>Archived</cx-button></div></section>
    <section class="${cx('card pad stack')}" aria-labelledby="${ids.dlg}h"><h2 id="${ids.dlg}h">Dialog</h2>
      <div><cx-button variant="secondary" id="${ids.open}">Discard changes</cx-button></div>
      <cx-dialog id="${ids.dlg}" heading="Discard unsaved changes?" confirm-label="Discard" cancel-label="Keep editing"><p style="margin:0">Your edits to the intake form will be lost.</p></cx-dialog></section>
    <section class="${cx('card pad stack')}" aria-labelledby="${ids.sel}h"><h2 id="${ids.sel}h">Select</h2>
      <cx-select id="${ids.sel}" label="Clinic state" options='["Arizona","California","Colorado","Florida","Georgia","Illinois","Massachusetts","New York","North Carolina","Ohio","Texas","Washington"]'></cx-select>
      <p class="${cx('muted small')}">Keyboard: focus the combobox, ArrowDown opens and moves, Enter picks, Escape closes.</p></section>
    <p role="status" aria-label="Last action" data-testid="ds-last-action" id="${ids.last}">Nothing yet</p></div>`;
  const last = (s: string) => { $(ids.last).textContent = s; };
  el.querySelectorAll<HTMLElement>('cx-button[data-action]').forEach((b) => b.addEventListener('click', () => { if (!b.hasAttribute('disabled')) last(b.dataset.action!); }));
  const dlg = $(ids.dlg) as any;
  $(ids.open).addEventListener('click', () => dlg.open());
  dlg.addEventListener('confirm', () => last('Changes discarded'));
  dlg.addEventListener('cancel', () => last('Kept editing'));
  $(ids.sel).addEventListener('change', (e: Event) => last(`Clinic state: ${(e as CustomEvent).detail || 'All'}`));
} });

// ---------- E-consent (closed shadow root widget) ----------
addRoute({ path: '/patient/consent', roles: ['patient'], title: 'Consent forms', nav: { section: 'nav.sec.care', icon: 'list' }, render: (el) => {
  const key = `parimipractice.consent.${session.user!.id}`;
  const ids = R('box', 'status', 'withdraw', 'h');
  const paint = () => {
    const rec = JSON.parse(localStorage.getItem(key) || 'null');
    el.innerHTML = `<section class="${cx('card pad stack')}" aria-labelledby="${ids.h}" style="max-width:720px"><h2 id="${ids.h}">Telehealth consent</h2>
      <div class="${cx('muted')}" style="max-height:160px;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:10px 12px" tabindex="0" aria-label="Consent terms">
        <p>I agree to receive care from ParimiPractice clinicians by secure video and phone. I understand that a telehealth visit may not replace an in-person exam, that my clinician may ask me to come in, and that my visit is recorded in my chart but not on video.</p>
        <p>I can withdraw this consent at any time from this page. ParimiPractice is a fictional training application; no real care is provided.</p></div>
      <div id="${ids.box}">${rec ? '' : `<cx-consent-signature></cx-consent-signature><p class="${cx('muted small')}">The signature box is a third-party widget in a closed shadow root. Keyboard path: Tab into it, type your full name, Tab, Space to tick “I agree”, Tab, Enter on Sign.</p>`}</div>
      <p role="status" aria-label="Consent status" data-testid="consent-status" id="${ids.status}">${rec ? `Signed by ${esc(rec.signature)} on ${esc(fmtDate(rec.signedAt.slice(0, 10)))} · ${esc(rec.id)}` : 'Not signed'}</p>
      ${rec ? `<div><button class="${cx('btn')}" id="${ids.withdraw}">Withdraw consent</button></div>` : ''}</section>`;
    if (rec) { $(ids.withdraw).onclick = () => { localStorage.removeItem(key); toast('Consent withdrawn.'); paint(); }; return; }
    el.querySelector('cx-consent-signature')!.addEventListener('signed', async (e: Event) => {
      const name = (e as CustomEvent).detail.name; $(ids.status).textContent = 'Saving your signature…';
      try { const r = await api('POST', '/consents', { form: 'telehealth', signature: name }); localStorage.setItem(key, JSON.stringify(r)); toast('Consent signed.'); paint(); }
      catch (x: any) { $(ids.status).textContent = x.message; }
    });
  };
  paint();
} });

addRoute({ path: '/patient/vitals', roles: ['patient'], title: 'Vitals', nav: { section: 'nav.sec.care', icon: 'lab' }, render: (el) => { const h = document.createElement('div'); el.appendChild(h); bpCard(h); } });

// ---------- Day planner ----------
addRoute({ path: '/provider/planner', roles: [...STAFF], title: 'Day planner', nav: { section: 'nav.sec.clinical', icon: 'cal' }, render: (el) => {
  const hp = hashParams(); const html5 = hp.get('dnd') === 'html5' || new URLSearchParams(location.search).get('dnd') === 'html5';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(hp.get('date') || '') ? hp.get('date')! : new Date().toISOString().slice(0, 10);
  const ids = R('date', 'grid', 'status', 'mode');
  el.innerHTML = `<div class="${cx('stack')}"><div class="${cx('row spread')}"><div class="${cx('row')}"><div class="${cx('field')}" style="margin:0"><label for="${ids.date}">Day</label><input type="date" class="${cx('input')}" id="${ids.date}" value="${date}"></div></div>
      <span class="${cx('badge')}" id="${ids.mode}" data-testid="planner-mode">${html5 ? 'Drag mode: HTML5 drag and drop' : 'Drag mode: pointer events'}</span></div>
    <p class="${cx('muted small')}">Drag an appointment to a new time, or focus it and press Alt+↑ / Alt+↓. Hover a card for “More actions”. Moves are saved and the patient gets a message.</p>
    <p role="status" aria-label="Planner status" data-testid="planner-status" id="${ids.status}"></p>
    <div id="${ids.grid}"></div></div>`;
  $(ids.date).onchange = () => { const v = ($(ids.date) as HTMLInputElement).value; if (v) location.hash = `#/provider/planner?date=${v}${html5 ? '&dnd=html5' : ''}`; };
  const status = (s: string) => { const n = $(ids.status); if (n) n.textContent = s; };
  const times: string[] = []; for (let i = 0; i < 18; i++) times.push(`${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
  let items: any[] = []; let closeMenu: (() => void) | null = null;
  const at = (start: string) => start.slice(11, 16);
  const paint = () => {
    const g = $(ids.grid); if (!g) return;
    g.innerHTML = `<div class="${cx('planner')}" role="list" aria-label="Day planner">${times.map((t) => { const here = items.filter((a) => at(a.start) === t);
      return `<div class="${cx('pslot')}" role="listitem" aria-label="${label12(t)}" data-slot="${date}T${t}:00"><div class="${cx('ptime')}" aria-hidden="true">${label12(t)}</div><div class="${cx('plane')}" data-drop>${here.map((a) =>
        `<article class="${cx('pcard')}" tabindex="0" data-appointment-id="${esc(a.id)}" data-testid="planner-card" ${html5 ? 'draggable="true"' : ''} aria-label="${esc(a.patient_name)} · ${label12(at(a.start))} · ${esc(a.reason)}"><b>${esc(a.patient_name)}</b> <span class="${cx('muted')}">${esc(a.reason)}</span>
          <button type="button" class="${cx('btn sm ghost')} ${cx('pmore')}" aria-haspopup="menu" aria-expanded="false" aria-label="More actions for ${esc(a.patient_name)}">⋯</button></article>`).join('')}</div></div>`; }).join('')}</div>`;
    g.querySelectorAll<HTMLElement>('article[data-appointment-id]').forEach(bindCard);
  };
  const slotOf = (x: number, y: number) => (document.elementsFromPoint(x, y).find((n) => (n as HTMLElement).dataset?.slot) as HTMLElement | undefined) ?? null;
  const highlight = (slot: HTMLElement | null) => { document.querySelectorAll('[data-slot] [data-drop]').forEach((n) => n.classList.remove(cx('ptarget'))); slot?.querySelector('[data-drop]')?.classList.add(cx('ptarget')); };
  const move = async (id: string, newStart: string) => {
    const a = items.find((x) => x.id === id); if (!a) return;
    if (a.start === newStart) { paint(); return; }
    if (!times.includes(at(newStart))) { status('That is outside clinic hours (8:00 AM – 5:00 PM).'); return; }
    if (items.some((x) => x.id !== id && x.start === newStart)) { status(`${label12(at(newStart))} is already booked. Pick an empty slot.`); paint(); return; }
    const old = a.start; a.start = newStart; paint(); status(`Moving ${a.patient_name} to ${label12(at(newStart))}…`);
    try {
      await api('PATCH', `/appointments/${encodeURIComponent(id)}`, { start: newStart, notify: true });
      status(`Moved ${a.patient_name} to ${label12(at(newStart))}. Patient notified.`); toast(`Moved to ${label12(at(newStart))}. ${a.patient_name} was notified.`);
      (document.querySelector(`article[data-appointment-id="${CSS.escape(id)}"]`) as HTMLElement | null)?.focus();
    } catch (x: any) { a.start = old; paint(); status(`Move failed: ${x.message}`); toast(x.message, 'err'); }
  };
  const step = (id: string, dir: -1 | 1) => { const a = items.find((x) => x.id === id); if (!a) return; const i = times.indexOf(at(a.start)) + dir;
    if (i < 0 || i >= times.length) { status(dir < 0 ? 'Already the first slot of the day.' : 'Already the last slot of the day.'); return; } move(id, `${date}T${times[i]}:00`); };
  function bindCard(card: HTMLElement) {
    const id = card.dataset.appointmentId!; const more = card.querySelector('button') as HTMLButtonElement;
    card.addEventListener('keydown', (e) => { if (e.target !== card) return; if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); step(id, e.key === 'ArrowUp' ? -1 : 1); } });
    more.onclick = (e) => {
      e.stopPropagation(); if (closeMenu) { const was = more.getAttribute('aria-expanded') === 'true'; closeMenu(); if (was) return; }
      const a = items.find((x) => x.id === id)!; const menu = document.createElement('div'); menu.className = cx('pmenu'); menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', `Actions for ${a.patient_name}`);
      menu.innerHTML = `<button type="button" role="menuitem" data-m="up">Move 30 minutes earlier</button><button type="button" role="menuitem" data-m="down">Move 30 minutes later</button><button type="button" role="menuitem" data-m="copy">Copy appointment ID</button>`;
      card.appendChild(menu); more.setAttribute('aria-expanded', 'true'); (menu.querySelector('button') as HTMLElement).focus();
      const off = (ev: MouseEvent) => { if (!menu.contains(ev.target as Node)) closeMenu?.(); };
      closeMenu = () => { menu.remove(); more.setAttribute('aria-expanded', 'false'); document.removeEventListener('mousedown', off); closeMenu = null; };
      setTimeout(() => document.addEventListener('mousedown', off));
      menu.addEventListener('keydown', (ev) => { const b = [...menu.querySelectorAll<HTMLElement>('button')]; const i = b.indexOf(document.activeElement as HTMLElement);
        if (ev.key === 'Escape') { closeMenu?.(); more.focus(); } if (ev.key === 'ArrowDown') { ev.preventDefault(); b[(i + 1) % b.length].focus(); } if (ev.key === 'ArrowUp') { ev.preventDefault(); b[(i - 1 + b.length) % b.length].focus(); } });
      menu.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = async (ev) => { ev.stopPropagation(); const m = b.dataset.m; closeMenu?.();
        if (m === 'up') step(id, -1); else if (m === 'down') step(id, 1);
        else { try { await navigator.clipboard.writeText(id); status(`Copied ${id}`); toast(`Copied ${id}`); } catch { status(`Appointment ID: ${id} (clipboard blocked)`); } } }));
    };
    if (html5) {
      card.addEventListener('dragstart', (e) => { e.dataTransfer!.setData('text/plain', id); e.dataTransfer!.effectAllowed = 'move'; card.classList.add(cx('pgrab')); });
      card.addEventListener('dragend', () => { card.classList.remove(cx('pgrab')); highlight(null); });
      return;
    }
    // Pointer-event drag: works with mouse, pen and touch; starts after 5 px so clicks and the menu button still work.
    card.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button,[role=menu]') || e.button !== 0) return;
      const sx = e.clientX, sy = e.clientY; let dragging = false; let target: HTMLElement | null = null;
      card.setPointerCapture?.(e.pointerId);
      const onMove = (ev: PointerEvent) => {
        if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        if (!dragging) { dragging = true; card.classList.add(cx('pgrab')); status(`Dragging ${items.find((x) => x.id === id)?.patient_name}…`); }
        card.style.transform = `translate(${ev.clientX - sx}px, ${ev.clientY - sy}px)`; target = slotOf(ev.clientX, ev.clientY); highlight(target);
      };
      const onUp = (ev: PointerEvent) => {
        card.removeEventListener('pointermove', onMove); card.removeEventListener('pointerup', onUp); card.removeEventListener('pointercancel', onUp);
        try { card.releasePointerCapture?.(ev.pointerId); } catch { /* already released */ }
        if (!dragging) return;
        target = slotOf(ev.clientX, ev.clientY) ?? target; highlight(null); card.style.transform = ''; card.classList.remove(cx('pgrab'));
        if (target && ev.type === 'pointerup') move(id, target.dataset.slot!); else { status('Drag cancelled.'); paint(); }
      };
      card.addEventListener('pointermove', onMove); card.addEventListener('pointerup', onUp); card.addEventListener('pointercancel', onUp);
    });
  }
  if (html5) {
    const g = $(ids.grid);
    g.addEventListener('dragover', (e) => { const s = (e.target as HTMLElement).closest('[data-slot]') as HTMLElement | null; if (s) { e.preventDefault(); e.dataTransfer!.dropEffect = 'move'; highlight(s); } });
    g.addEventListener('dragleave', (e) => { if (!(e.relatedTarget as HTMLElement)?.closest?.('[data-slot]')) highlight(null); });
    g.addEventListener('drop', (e) => { const s = (e.target as HTMLElement).closest('[data-slot]') as HTMLElement | null; highlight(null); if (!s) return; e.preventDefault(); const id = e.dataTransfer!.getData('text/plain'); if (id) move(id, s.dataset.slot!); });
  }
  load($(ids.grid), () => api('GET', `/schedule?date=${date}`), (d: any) => { items = d.items; paint(); status(`${items.length} appointments on ${fmtDate(date)} with ${d.provider.name}.`); });
} });
