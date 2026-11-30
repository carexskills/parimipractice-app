// Section 5 widgets embedded in existing pages (kept out of the route modules so nav order does not change).
import { cx, esc, $, R, api, session, toast } from '../core';

/** Medications page: "Connect pharmacy" opens an OAuth-style popup window and waits for its postMessage. */
export function pharmacyConnect(host: HTMLElement) {
  const key = `parimipractice.pharmacy.${session.user!.id}`; const ids = R('btn', 'st');
  const paint = () => {
    const c = JSON.parse(localStorage.getItem(key) || 'null');
    host.innerHTML = `<section class="${cx('card pad row spread')}" aria-label="Pharmacy connection"><div><b>RxLink pharmacy account</b><div class="${cx('muted small')}" role="status" aria-label="Pharmacy connection status" id="${ids.st}">${c ? `Connected as ${esc(c.account)}` : 'Not connected'}</div></div>
      <button type="button" class="${cx(c ? 'btn' : 'btn primary')}" id="${ids.btn}">${c ? 'Disconnect pharmacy' : 'Connect pharmacy'}</button></section>`;
    $(ids.btn).onclick = () => {
      if (c) { localStorage.removeItem(key); toast('Pharmacy disconnected.'); paint(); return; }
      const state = Math.random().toString(36).slice(2, 10);
      const w = window.open(`/frames/oauth.html?client_id=parimipractice&state=${state}&scope=fills+refills`, 'pp-oauth', 'popup,width=480,height=640');
      if (!w) { $(ids.st).textContent = 'Your browser blocked the sign-in window. Allow pop-ups and try again.'; return; }
      $(ids.st).textContent = 'Waiting for RxLink sign-in…';
      const onMsg = (e: MessageEvent) => {
        if (e.origin !== location.origin || e.data?.type !== 'parimipractice:oauth-result' || e.data.state !== state) return;
        window.removeEventListener('message', onMsg); clearInterval(watch);
        if (e.data.ok) { localStorage.setItem(key, JSON.stringify({ account: e.data.account, code: e.data.code, at: new Date().toISOString() })); toast('Pharmacy connected.'); paint(); }
        else { const s = $(ids.st); if (s) s.textContent = 'Connection cancelled.'; }
      };
      window.addEventListener('message', onMsg);
      const watch = window.setInterval(() => { if (w.closed) { clearInterval(watch); window.removeEventListener('message', onMsg); const s = $(ids.st); if (s && s.textContent === 'Waiting for RxLink sign-in…') s.textContent = 'Sign-in window closed. Not connected.'; } }, 500);
    };
  };
  paint();
}

/** Find care: "Use my location" → navigator.geolocation → nearest clinics from the API. */
export function nearestClinic(host: HTMLElement) {
  const ids = R('btn', 'out');
  host.innerHTML = `<div class="${cx('row')}" style="align-items:center"><button type="button" class="${cx('btn sm')}" id="${ids.btn}">Use my location</button><div role="status" aria-label="Nearest clinic" id="${ids.out}" class="${cx('small')}"></div></div>`;
  $(ids.btn).onclick = () => {
    const out = $(ids.out); if (!('geolocation' in navigator)) { out.textContent = 'Location is not available in this browser.'; return; }
    out.innerHTML = `<span class="${cx('spinner')}"></span> Finding clinics near you…`;
    navigator.geolocation.getCurrentPosition(async (p) => {
      try { const d = await api('GET', `/clinics/nearest?lat=${p.coords.latitude.toFixed(4)}&lng=${p.coords.longitude.toFixed(4)}`); const n = d.items[0];
        if (!$(ids.out)) return; out.innerHTML = n ? `Nearest clinic: <b>${esc(n.name)}</b> · ${esc(n.city)}, ${esc(n.state)} · ${n.distanceMiles} mi${d.items.slice(1).length ? `<div class="${cx('muted')}">Also near you: ${d.items.slice(1).map((c: any) => `${esc(c.name)} (${c.distanceMiles} mi)`).join(', ')}</div>` : ''}` : 'No clinics found.'; }
      catch (e: any) { out.textContent = e.message; }
    }, (err) => { out.textContent = err.code === 1 ? 'Location permission was denied. Search by city instead.' : 'Could not get your location. Search by city instead.'; }, { timeout: 10000 });
  };
}

/** Insurance: copy the member ID to the clipboard. */
export function copyMemberId(host: HTMLElement, memberId: string) {
  const ids = R('btn', 'st');
  host.innerHTML = `<button type="button" class="${cx('btn sm')}" id="${ids.btn}">Copy member ID</button> <span role="status" aria-label="Clipboard status" class="${cx('small muted')}" id="${ids.st}"></span>`;
  $(ids.btn).onclick = async () => {
    try { await navigator.clipboard.writeText(memberId); $(ids.st).textContent = `Copied ${memberId}`; toast('Member ID copied.'); }
    catch { $(ids.st).textContent = 'Clipboard access was blocked. Select the ID and copy it.'; }
  };
}
