// Admin / operations.
import { cx, esc, $, R, api, toast, load, skel, skelRows, badge, lineChart, downloadCsv, overlay } from '../core';
import { addRoute, onLeave } from '../app';
const A = ['admin'] as const; const nav = (icon: string) => ({ section: 'nav.sec.ops', icon });

addRoute({ path: '/admin/overview', roles: [...A], title: 'nav.overview', nav: nav('chart'), render: (el) => {
  const ids = R('kpis', 'chart', 'range', 'feed', 'pause', 'updated', 'reset');
  el.innerHTML = `<div class="${cx('stack')}"><div class="${cx('grid g4')}" id="${ids.kpis}">${Array.from({ length: 4 }, () => `<div class="${cx('card kpi')}">${skel(14, '60%')}<div style="height:10px"></div>${skel(30, '80%')}</div>`).join('')}</div>
    <div class="${cx('grid g21')}"><section class="${cx('card')}"><div class="${cx('cardhead')}"><h3>Visits per day</h3><div class="${cx('row')}" role="group" aria-label="Range" id="${ids.range}">${[7, 14, 30].map((d) => `<button class="${cx('btn sm')}" aria-pressed="${d === 14}" data-d="${d}">${d}d</button>`).join('')}</div></div><div class="${cx('pad')}"><canvas class="${cx('chart')}" id="${ids.chart}" data-testid="visits-chart"></canvas><p class="${cx('muted small')}" style="margin:6px 0 0"><span style="color:#0e7c86">■</span> In person &nbsp; <span style="color:#f2a541">■</span> Virtual</p></div></section>
      <section class="${cx('card')}"><div class="${cx('cardhead')}"><h3>Live audit feed</h3><div class="${cx('row')}"><span class="${cx('live')}" id="${ids.updated}">Live</span><button class="${cx('btn sm')}" id="${ids.pause}" aria-pressed="false">Pause</button></div></div><div class="${cx('feed')}" id="${ids.feed}" aria-live="polite">${skelRows(5, 34)}</div></section></div>
    <div class="${cx('row spread')}"><p class="${cx('muted small')}" style="margin:0">KPIs are recalculated on every refresh, so numbers change between loads by design. Demo data resets daily (00:00 UTC).</p><button class="${cx('btn sm danger')}" id="${ids.reset}">Reset demo data</button></div></div>`;
  $(ids.reset).onclick = async () => { if (!confirm('Restore the demo patient, demo users, flags and locations to their starting state?')) return; try { await api('POST', '/admin/reset-demo'); toast('Demo data restored.'); } catch (x: any) { toast(x.message, 'err'); } };
  load($(ids.kpis), () => api('GET', '/admin/kpis'), (k) => {
    const d = (v: number, inv = false) => `<span class="${cx((v >= 0) !== inv ? 'up' : 'down')}">${v >= 0 ? '▲' : '▼'} ${Math.abs(v)}%</span>`;
    const card = (l: string, v: string, extra: string) => `<div class="${cx('card kpi')}"><div class="${cx('label')}">${l}</div><div class="${cx('value')}" data-testid="kpi-value">${v}</div>${extra}</div>`;
    $(ids.kpis).innerHTML = card('Visits today', k.visitsToday.toLocaleString(), d(k.deltas.visits)) + card('Avg. wait', k.waitMinutes + ' min', d(k.deltas.wait, true)) + card('No-show rate', k.noShowRate + '%', d(k.deltas.noShow, true)) + card('Patients · providers · sites', `${k.patients.toLocaleString()}`, `<span class="${cx('muted small')}">${k.providers} providers · ${k.locations} locations</span>`);
  }, $(ids.kpis).innerHTML);
  const chartHost = $(ids.chart).parentElement as HTMLElement;
  const chart = (days: number) => load(chartHost, () => api('GET', `/admin/visits-series?days=${days}`), (s) => {
    const host = chartHost; host.innerHTML = `<canvas class="${cx('chart')}" id="${ids.chart}" data-testid="visits-chart"></canvas><p class="${cx('muted small')}" style="margin:6px 0 0"><span style="color:#0e7c86">■</span> In person &nbsp; <span style="color:#f2a541">■</span> Virtual</p>`;
    requestAnimationFrame(() => lineChart($(ids.chart) as HTMLCanvasElement, [{ label: 'In person', color: '#0e7c86', values: s.points.map((p: any) => p.inPerson) }, { label: 'Virtual', color: '#f2a541', values: s.points.map((p: any) => p.virtual) }], s.points.map((p: any) => p.date.slice(5)), { bars: true }));
  }, skel(280));
  $(ids.range).querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => { $(ids.range).querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); chart(+b.dataset.d!); }));
  chart(14);
  liveAudit($(ids.feed), $(ids.pause), 12);
} });

function liveAudit(feed: HTMLElement, pauseBtn: HTMLElement | null, max: number, onRows?: (rows: any[]) => void) {
  let last = 0, paused = false, alive = true, rows: any[] = [];
  const paint = () => { feed.innerHTML = rows.slice(0, max).map((r) => `<div class="${cx('feeditem')}" data-testid="audit-row"><time>${new Date(r.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</time><div><b>${esc(r.actor)}</b> <span class="${cx('muted small')}">${esc(r.role)}</span><div><code>${esc(r.action)}</code> · ${esc(r.target)}</div></div></div>`).join('') || `<div class="${cx('empty')}">No activity yet</div>`; onRows?.(rows); };
  const tick = async () => { if (!alive) return; if (!paused) { try { const d = await api('GET', `/audit?live=1&since=${last}`, undefined, { retry429: false }); if (d.items.length) { last = Math.max(last, ...d.items.map((x: any) => x.id)); rows = [...d.items, ...rows].slice(0, 200); paint(); } else if (!rows.length) paint(); } catch { /* keep polling */ } } if (alive) setTimeout(tick, 3000); };
  tick(); onLeave(() => (alive = false));
  if (pauseBtn) pauseBtn.onclick = () => { paused = !paused; pauseBtn.textContent = paused ? 'Resume' : 'Pause'; pauseBtn.setAttribute('aria-pressed', String(paused)); };
  return () => rows;
}

addRoute({ path: '/admin/audit', roles: [...A], title: 'nav.audit', nav: nav('shield'), render: (el) => {
  const ids = R('feed', 'pause', 'csv', 'filter');
  el.innerHTML = `<section class="${cx('card')}"><div class="${cx('cardhead')}"><div class="${cx('row')}"><h3>Audit log</h3><span class="${cx('live')}">Live</span></div><div class="${cx('row')}"><input class="${cx('input')}" id="${ids.filter}" type="search" placeholder="Filter by action or person" aria-label="Filter audit log" style="width:240px"><button class="${cx('btn sm')}" id="${ids.pause}" aria-pressed="false">Pause</button><button class="${cx('btn sm')}" id="${ids.csv}">Export CSV</button><a class="${cx('btn sm ghost')}" href="#/admin/audit/history">Audit history</a></div></div>
    <div class="${cx('feed')}" id="${ids.feed}" style="max-height:640px">${skelRows(8, 34)}</div></section>`;
  const get = liveAudit($(ids.feed), $(ids.pause), 200, () => applyFilter());
  const applyFilter = () => { const q = ($(ids.filter) as HTMLInputElement)?.value.toLowerCase() || ''; $(ids.feed)?.querySelectorAll<HTMLElement>('[data-testid=audit-row]').forEach((n) => (n.hidden = !!q && !n.textContent!.toLowerCase().includes(q))); };
  $(ids.filter).oninput = applyFilter;
  $(ids.csv).onclick = () => downloadCsv(`parimipractice-audit-${new Date().toISOString().slice(0, 10)}.csv`, get().map((r: any) => ({ id: r.id, at: r.at, actor: r.actor, role: r.role, action: r.action, target: r.target, detail: r.detail })));
} });

addRoute({ path: '/admin/locations', roles: [...A], title: 'nav.locations', nav: nav('pin'), render: (el) => {
  const ids = R('list', 'type', 'add', 'prov');
  el.innerHTML = `<div class="${cx('grid g21')}"><section class="${cx('card')}"><div class="${cx('cardhead')}"><h3>Locations</h3><div class="${cx('row')}"><select class="${cx('select')}" id="${ids.type}" aria-label="Filter by type"><option value="">All types</option><option>Primary care clinic</option><option>Urgent care</option><option>Network hospital</option></select><button class="${cx('btn sm primary')}" id="${ids.add}">Add location</button></div></div><div id="${ids.list}" class="${cx('tablewrap')}"></div></section>
    <section class="${cx('card')}"><div class="${cx('cardhead')}"><h3>Providers</h3></div><div class="${cx('pad')}" id="${ids.prov}"><p class="${cx('muted')}">Select a location to see its providers.</p></div></section></div>`;
  const draw = () => load($(ids.list), () => api('GET', '/clinics?type=' + encodeURIComponent(($(ids.type) as HTMLSelectElement).value)), (d) => {
    $(ids.list).innerHTML = `<table class="${cx('table')}"><thead><tr><th>Location</th><th>Type</th><th>City</th><th>Hours</th><th>Active</th></tr></thead><tbody>${d.items.map((c: any) => `<tr data-id="${c.id}"><td><button class="${cx('btn ghost sm')}" data-open="${c.id}" style="padding:0;text-align:left"><b>${esc(c.name)}</b></button><div class="${cx('muted small')}">${esc(c.address)} · ${esc(c.phone)}</div></td><td>${esc(c.type)}</td><td>${esc(c.city)}, ${esc(c.state)}</td><td class="${cx('small')}">${esc(c.hours)}</td>
      <td><label class="${cx('switch teal')}"><input type="checkbox" data-active="${c.id}" ${c.active ? 'checked' : ''} aria-label="${esc(c.name)} active"></label></td></tr>`).join('')}</tbody></table>`;
    $(ids.list).querySelectorAll<HTMLInputElement>('[data-active]').forEach((cb) => (cb.onchange = async () => {
      const c = d.items.find((x: any) => x.id === cb.dataset.active);
      if (!cb.checked && !confirm(`Deactivate ${c.name}? Patients will no longer be able to book there.`)) { cb.checked = true; return; }
      try { await api('PATCH', `/clinics/${c.id}`, { active: cb.checked }); toast(`${c.name} ${cb.checked ? 'activated' : 'deactivated'}.`); } catch (x: any) { cb.checked = !cb.checked; toast(x.message, 'err'); }
    }));
    $(ids.list).querySelectorAll<HTMLButtonElement>('[data-open]').forEach((b) => (b.onclick = () => providers(d.items.find((x: any) => x.id === b.dataset.open))));
  }, skelRows(8, 40));
  const providers = (c: any) => load($(ids.prov), () => api('GET', `/providers?clinicId=${c.id}&size=50`), (d) => {
    const f = R('addp');
    $(ids.prov).innerHTML = `<h3>${esc(c.name)}</h3><p class="${cx('muted small')}">${d.total} providers</p>${d.items.map((p: any) => `<div class="${cx('row spread')}" style="padding:8px 0;border-bottom:1px solid #eef2f6"><div><b>${esc(p.name)}, ${esc(p.title)}</b><div class="${cx('muted small')}">${esc(p.specialty)}</div></div><label class="${cx('switch teal small')}"><input type="checkbox" data-acc="${p.id}" ${p.accepting ? 'checked' : ''}> Accepting</label></div>`).join('')}<button class="${cx('btn sm')}" id="${f.addp}" style="margin-top:12px">Add provider</button>`;
    $(ids.prov).querySelectorAll<HTMLInputElement>('[data-acc]').forEach((cb) => (cb.onchange = async () => { try { await api('PATCH', `/providers/${cb.dataset.acc}`, { accepting: cb.checked }); toast('Provider updated.'); } catch (x: any) { cb.checked = !cb.checked; toast(x.message, 'err'); } }));
    $(f.addp).onclick = () => addProvider(c, () => providers(c));
  }, skelRows(4, 36));
  $(ids.type).onchange = draw;
  $(ids.add).onclick = () => {
    const f = R('form', 'name', 'type', 'city', 'state', 'err');
    const m = overlay('modal', 'Add location', `<form id="${f.form}" class="${cx('stack')}"><div class="${cx('field')}"><label for="${f.name}">Name</label><input class="${cx('input')}" id="${f.name}" value="ParimiPractice "></div><div class="${cx('field')}"><label for="${f.type}">Type</label><select class="${cx('select')}" id="${f.type}"><option>Primary care clinic</option><option>Urgent care</option><option>Network hospital</option></select></div>
      <div class="${cx('grid g2')}"><div class="${cx('field')}"><label for="${f.city}">City</label><input class="${cx('input')}" id="${f.city}"></div><div class="${cx('field')}"><label for="${f.state}">State</label><select class="${cx('select')}" id="${f.state}">${['AZ', 'CA', 'CO', 'FL', 'GA', 'IL', 'MA', 'NC', 'NY', 'OH', 'TX', 'WA'].map((s) => `<option>${s}</option>`).join('')}</select></div></div><div id="${f.err}" class="${cx('err')}" role="alert"></div><button class="${cx('btn primary')}">Create location</button></form>`);
    m.el.dataset.overlay = '1';
    $(f.form).onsubmit = async (e) => { e.preventDefault(); try { const v = (k: keyof typeof f) => ($(f[k]) as HTMLInputElement).value.trim(); await api('POST', '/clinics', { name: v('name'), type: v('type'), city: v('city'), state: v('state') }); m.close(); toast('Location created.'); draw(); } catch (x: any) { $(f.err).textContent = x.message; } };
  };
  draw();
} });
function addProvider(c: any, after: () => void) {
  const f = R('form', 'name', 'title', 'spec', 'virt', 'err');
  const m = overlay('modal', `Add provider · ${c.name}`, `<form id="${f.form}" class="${cx('stack')}"><div class="${cx('grid g2')}"><div class="${cx('field')}"><label for="${f.name}">Full name</label><input class="${cx('input')}" id="${f.name}"></div><div class="${cx('field')}"><label for="${f.title}">Credential</label><select class="${cx('select')}" id="${f.title}"><option>MD</option><option>DO</option><option>NP</option><option>PA</option></select></div></div>
    <div class="${cx('field')}"><label for="${f.spec}">Specialty</label><select class="${cx('select')}" id="${f.spec}">${['Primary Care', 'Pediatrics', 'Cardiology', 'Dermatology', 'Endocrinology', 'Orthopedics', 'Behavioral Health', "Women's Health", 'Neurology', 'Physical Therapy'].map((s) => `<option>${s}</option>`).join('')}</select></div>
    <label><input type="checkbox" id="${f.virt}" checked> Offers video visits</label><div id="${f.err}" class="${cx('err')}" role="alert"></div><button class="${cx('btn primary')}">Add provider</button></form>`);
  m.el.dataset.overlay = '1';
  $(f.form).onsubmit = async (e) => { e.preventDefault(); try { await api('POST', '/providers', { name: ($(f.name) as HTMLInputElement).value, title: ($(f.title) as HTMLSelectElement).value, specialty: ($(f.spec) as HTMLSelectElement).value, clinicId: c.id, virtual: ($(f.virt) as HTMLInputElement).checked }); m.close(); toast('Provider added.'); after(); } catch (x: any) { $(f.err).textContent = x.message; } };
}

addRoute({ path: '/admin/users', roles: [...A], title: 'nav.users', nav: nav('users'), render: (el) => {
  const ids = R('list');
  el.innerHTML = `<section class="${cx('card')}"><div class="${cx('cardhead')}"><h3>Users & roles</h3><span class="${cx('muted small')}">Role changes take effect at the user’s next sign-in</span></div><div id="${ids.list}" class="${cx('tablewrap')}"></div></section>`;
  load($(ids.list), () => api('GET', '/users'), (d) => {
    $(ids.list).innerHTML = `<table class="${cx('table')}"><thead><tr><th>Name</th><th>Email</th><th>Location</th><th>Role</th><th>Status</th></tr></thead><tbody>${d.items.map((u: any) => `<tr><td><b>${esc(u.name)}</b></td><td class="${cx('small')}">${esc(u.email)}</td><td class="${cx('small')}">${esc(u.clinic ?? '—')}</td>
      <td><select class="${cx('select')}" data-role="${u.id}" aria-label="Role for ${esc(u.name)}" ${u.id === 'U-ADMIN' ? 'disabled' : ''}>${['patient', 'doctor', 'nurse', 'frontdesk', 'admin'].map((r) => `<option ${r === u.role ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
      <td>${u.id === 'U-ADMIN' ? badge('Active') : `<button class="${cx('btn sm ' + (u.locked ? '' : 'danger'))}" data-lock="${u.id}" data-locked="${u.locked}">${u.locked ? 'Unlock' : 'Lock'}</button>`}</td></tr>`).join('')}</tbody></table>`;
    $(ids.list).querySelectorAll<HTMLSelectElement>('[data-role]').forEach((s) => { const orig = s.value; s.onchange = async () => { const u = d.items.find((x: any) => x.id === s.dataset.role); if (!confirm(`Change ${u.name}'s role from ${orig} to ${s.value}?`)) { s.value = orig; return; } try { await api('PATCH', `/users/${u.id}`, { role: s.value }); toast(`${u.name} is now ${s.value}.`); } catch (x: any) { s.value = orig; toast(x.message, 'err'); } }; });
    $(ids.list).querySelectorAll<HTMLButtonElement>('[data-lock]').forEach((b) => (b.onclick = async () => { const lock = b.dataset.locked !== '1'; try { await api('PATCH', `/users/${b.dataset.lock}`, { locked: lock }); toast(lock ? 'Account locked.' : 'Account unlocked.'); b.dataset.locked = lock ? '1' : '0'; b.textContent = lock ? 'Unlock' : 'Lock'; b.className = cx('btn sm ' + (lock ? '' : 'danger')); } catch (x: any) { toast(x.message, 'err'); } }));
  }, skelRows(8, 40));
} });

addRoute({ path: '/admin/flags', roles: [...A], title: 'nav.flags', nav: nav('flag'), render: (el) => {
  const ids = R('list');
  el.innerHTML = `<div class="${cx('stack')}"><div class="${cx('alert info')}">Flags are read by the portals at page load. The A/B banner splits users by a hash of their user id against the rollout %.</div><div class="${cx('grid g2')}" id="${ids.list}"></div></div>`;
  load($(ids.list), () => api('GET', '/flags'), (d) => {
    $(ids.list).innerHTML = d.items.map((f: any) => `<article class="${cx('card pad stack')}" data-flag="${f.key}"><div class="${cx('row spread')}"><h3><code>${esc(f.key)}</code></h3><label class="${cx('switch teal')}"><input type="checkbox" data-k="enabled" ${f.enabled ? 'checked' : ''} aria-label="Enable ${esc(f.key)}"> Enabled</label></div>
      <p class="${cx('muted')}" style="margin:0">${esc(f.description)}</p><div class="${cx('field')}"><label>Rollout: <output>${f.rollout}</output>%</label><input type="range" min="0" max="100" step="5" value="${f.rollout}" data-k="rollout" aria-label="Rollout percent for ${esc(f.key)}"></div>
      ${f.key === 'portal_banner' ? `<div class="${cx('field')}"><label>Variant</label><select class="${cx('select')}" data-k="variant"><option value="split" ${f.variant === 'split' ? 'selected' : ''}>A/B split</option><option value="A" ${f.variant === 'A' ? 'selected' : ''}>Everyone sees A</option><option value="B" ${f.variant === 'B' ? 'selected' : ''}>Everyone sees B</option></select></div>` : ''}
      <div class="${cx('row spread')}"><span class="${cx('muted small')}">Updated ${new Date(f.updated_at).toLocaleString()}</span><button class="${cx('btn sm primary')}" data-save>Save</button></div></article>`).join('');
    $(ids.list).querySelectorAll<HTMLElement>('[data-flag]').forEach((card) => {
      const range = card.querySelector('input[type=range]') as HTMLInputElement; range.oninput = () => (card.querySelector('output')!.textContent = range.value);
      (card.querySelector('[data-save]') as HTMLButtonElement).onclick = async () => {
        const body: any = { enabled: (card.querySelector('[data-k=enabled]') as HTMLInputElement).checked, rollout: +range.value }; const v = card.querySelector('[data-k=variant]') as HTMLSelectElement | null; if (v) body.variant = v.value;
        try { await api('PATCH', `/flags/${card.dataset.flag}`, body); toast(`Flag ${card.dataset.flag} saved.`); } catch (x: any) { toast(x.message, 'err'); }
      };
    });
  }, `<div>${skel(180)}</div><div>${skel(180)}</div>`);
} });
