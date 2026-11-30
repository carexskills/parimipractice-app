// Section 7 pages: the auditor's access log (read-only compliance role) and the patient's view of lab orders a provider placed.
import { cx, esc, $, R, api, load, fmtDate, downloadCsv } from '../core';
import { addRoute, onLeave } from '../app';

// ---------- Access log (admin + auditor) ----------
addRoute({ path: '/audit/access-log', roles: ['admin', 'auditor'], title: 'nav.accesslog', nav: { section: 'nav.sec.ops', icon: 'shield' }, render: (el) => {
  const ids = R('q', 'list', 'csv', 'count');
  el.innerHTML = `<section class="${cx('card')}" aria-labelledby="${ids.list}h"><div class="${cx('cardhead')}"><h2 id="${ids.list}h" style="margin:0;font-size:18px">Access log</h2><div class="${cx('row')}">
      <input class="${cx('input')}" id="${ids.q}" type="search" aria-label="Filter access log" placeholder="Person, action or record" style="width:240px"><button class="${cx('btn sm')}" id="${ids.csv}">Export CSV</button></div></div>
    <p class="${cx('muted small')}" style="margin:0 16px 8px">Read-only. Who opened or changed what, newest first. Auditors can read this log but cannot open clinical notes.</p>
    <p class="${cx('muted small')}" style="margin:0 16px 8px" role="status" aria-label="Access log count" id="${ids.count}"></p><div class="${cx('tablewrap')}" id="${ids.list}"></div></section>`;
  let rows: any[] = [];
  const paint = () => {
    const q = (($(ids.q) as HTMLInputElement)?.value || '').toLowerCase(); const view = rows.filter((r) => !q || `${r.actor} ${r.role} ${r.action} ${r.target} ${r.detail}`.toLowerCase().includes(q));
    $(ids.count).textContent = `Showing ${view.length} of ${rows.length} entries`;
    $(ids.list).innerHTML = `<table class="${cx('table')}" aria-label="Access log"><thead><tr><th scope="col">Time</th><th scope="col">Person</th><th scope="col">Role</th><th scope="col">Action</th><th scope="col">Record</th></tr></thead><tbody>${view.map((r) => `<tr data-testid="access-row"><td>${esc(new Date(r.at).toLocaleString())}</td><td>${esc(r.actor)}</td><td>${esc(r.role)}</td><td><code>${esc(r.action)}</code></td><td>${esc(r.target || '')}</td></tr>`).join('')}</tbody></table>`;
  };
  load($(ids.list), () => api('GET', '/audit?since=0'), (d) => { rows = d.items; paint(); });
  $(ids.q).oninput = paint;
  $(ids.csv).onclick = () => downloadCsv(`parimipractice-access-log-${new Date().toISOString().slice(0, 10)}.csv`, rows.map((r) => ({ id: r.id, at: r.at, actor: r.actor, role: r.role, action: r.action, target: r.target })));
} });

// ---------- Patient: lab orders placed by the care team ----------
addRoute({ path: '/patient/lab-orders', roles: ['patient'], title: 'nav.laborders', nav: { section: 'nav.sec.care', icon: 'lab' }, render: (el) => {
  const ids = R('list', 'st');
  el.innerHTML = `<section class="${cx('card')}" aria-labelledby="${ids.list}h"><div class="${cx('cardhead')}"><h2 id="${ids.list}h" style="margin:0;font-size:18px">Lab orders</h2><span class="${cx('live')}">Live</span></div>
    <p class="${cx('muted small')}" style="margin:0 16px 8px">Tests your care team ordered for you. New orders appear here within a few seconds.</p>
    <p class="${cx('muted small')}" style="margin:0 16px 8px" role="status" aria-label="Lab orders status" id="${ids.st}"></p><div class="${cx('tablewrap')}" id="${ids.list}"></div></section>`;
  const paint = (items: any[]) => {
    $(ids.st).textContent = items.length ? `${items.length} lab order${items.length === 1 ? '' : 's'}` : 'No lab orders yet';
    $(ids.list).innerHTML = items.length ? `<table class="${cx('table')}" aria-label="Lab orders"><thead><tr><th scope="col">Order</th><th scope="col">Test</th><th scope="col">Priority</th><th scope="col">Status</th><th scope="col">Ordered</th></tr></thead><tbody>${items.map((o) => `<tr data-testid="lab-order-row" data-order-id="${esc(o.id)}"><td>${esc(o.id)}</td><td>${esc(o.panel)}</td><td>${esc(o.priority)}</td><td>${esc(o.status)}</td><td>${esc(fmtDate(o.created_at))}</td></tr>`).join('')}</tbody></table>` : `<p class="${cx('muted')}" style="padding:16px">No lab orders yet.</p>`;
  };
  load($(ids.list), () => api('GET', '/lab-orders'), (d) => paint(d.items));
  const iv = setInterval(() => api('GET', '/lab-orders').then((d) => { if ($(ids.list)) paint(d.items); }).catch(() => undefined), 5000); onLeave(() => clearInterval(iv));
} });
