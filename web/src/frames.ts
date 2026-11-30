// Scripts for the nested checkout/payment iframes and the visit-summary tab.
const page = document.body.dataset.frame;
const qs = new URLSearchParams(location.search);
const $ = (s: string) => document.querySelector(s) as HTMLElement;
const rnd = (p: string) => `${p}-${Math.random().toString(36).slice(2, 7)}`;
const money = (c: number) => (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

if (page === 'checkout') {
  const amount = +(qs.get('amount') || 0); const bill = qs.get('bill') || ''; const ids = { name: rnd('name'), zip: rnd('zip'), email: rnd('email') };
  let token = '';
  $('#root').innerHTML = `<h1>Secure checkout</h1><p class="muted">${esc(qs.get('desc'))} · <b>${money(amount)}</b> · ${esc(bill)}</p>
    <div class="grid"><div class="f"><label for="${ids.name}">Name on account</label><input id="${ids.name}" autocomplete="name" value=""></div><div class="f"><label for="${ids.zip}">Billing ZIP code</label><input id="${ids.zip}" inputmode="numeric" maxlength="5"></div></div>
    <div class="f"><label for="${ids.email}">Email for receipt</label><input id="${ids.email}" type="email"></div>
    <h2>Card details</h2><iframe title="Card payment" src="/frames/payment.html?amount=${amount}" class="pay"></iframe>
    <p id="status" role="status" class="muted">Waiting for card authorization…</p><p id="err" role="alert" class="err"></p>
    <button id="place" class="btn" disabled>Pay ${money(amount)}</button>`;
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin) return;
    if (e.data?.type === 'parimipractice:payment-authorized') { token = e.data.token; $('#status').textContent = `✓ Card ending ${e.data.last4} authorized`; ($('#place') as HTMLButtonElement).disabled = false; }
    if (e.data?.type === 'parimipractice:frame-height') { const pf = document.querySelector('iframe.pay') as HTMLElement | null; if (pf) pf.style.height = `${Math.max(200, Math.min(700, +e.data.height || 230))}px`; }
    if (e.data?.type === 'parimipractice:payment-declined') { token = ''; $('#status').textContent = 'Card declined. Try another card.'; ($('#place') as HTMLButtonElement).disabled = true; }
  });
  $('#place').onclick = () => {
    const name = (document.getElementById(ids.name) as HTMLInputElement).value.trim(); const zip = (document.getElementById(ids.zip) as HTMLInputElement).value.trim();
    if (!name || !/^\d{5}$/.test(zip)) { $('#err').textContent = 'Enter the name on the account and a 5-digit ZIP code.'; return; }
    $('#err').textContent = ''; ($('#place') as HTMLButtonElement).disabled = true; $('#place').textContent = 'Processing…';
    setTimeout(() => window.parent.postMessage({ type: 'parimipractice:checkout-complete', billId: bill, token }, location.origin), 800 + Math.random() * 1200);
  };
}

if (page === 'payment') {
  const ids = { num: rnd('cc'), exp: rnd('exp'), cvc: rnd('cvc') };
  $('#root').innerHTML = `<div class="sk"></div><div class="sk"></div><div class="sk" style="width:60%"></div><p class="muted">Loading secure card form…</p>`;
  setTimeout(() => {
    $('#root').innerHTML = `<div class="f"><label for="${ids.num}">Card number</label><input id="${ids.num}" inputmode="numeric" autocomplete="cc-number" placeholder="1234 1234 1234 1234" maxlength="19"></div>
      <div class="grid"><div class="f"><label for="${ids.exp}">Expiry (MM/YY)</label><input id="${ids.exp}" autocomplete="cc-exp" placeholder="MM/YY" maxlength="5"></div><div class="f"><label for="${ids.cvc}">CVC</label><input id="${ids.cvc}" inputmode="numeric" autocomplete="cc-csc" placeholder="123" maxlength="4"></div></div>
      <button id="auth" class="btn sec">Authorize card</button><p id="msg" role="status" class="muted">🔒 Simulated card vault · no real payments</p>`;
    const num = document.getElementById(ids.num) as HTMLInputElement;
    num.oninput = () => (num.value = num.value.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 '));
    const exp = document.getElementById(ids.exp) as HTMLInputElement; exp.oninput = () => { const d = exp.value.replace(/\D/g, '').slice(0, 4); exp.value = d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d; };
    $('#auth').onclick = () => {
      const n = num.value.replace(/\s/g, ''); const e = exp.value; const c = (document.getElementById(ids.cvc) as HTMLInputElement).value; const msg = $('#msg');
      if (n.length !== 16 || !/^\d\d\/\d\d$/.test(e) || c.length < 3) { msg.textContent = 'Enter a 16-digit card number, expiry and CVC.'; msg.className = 'err'; return; }
      msg.className = 'muted'; msg.textContent = 'Authorizing…'; ($('#auth') as HTMLButtonElement).disabled = true;
      setTimeout(() => {
        ($('#auth') as HTMLButtonElement).disabled = false;
        if (n === '4000000000000002') { msg.textContent = 'Declined by issuer (test card).'; msg.className = 'err'; window.parent.postMessage({ type: 'parimipractice:payment-declined' }, location.origin); return; }
        const authorize = () => { msg.textContent = '✓ Authorized'; msg.className = 'ok'; window.parent.postMessage({ type: 'parimipractice:payment-authorized', token: 'tok_' + Math.random().toString(36).slice(2, 12), last4: n.slice(-4) }, location.origin); };
        if (n === '4000000000003220') { // 3-D Secure test card: the bank's challenge opens in a nested iframe (checkout → payment → 3-D Secure)
          msg.textContent = 'Your bank wants to confirm it’s you…'; msg.className = 'muted'; ($('#auth') as HTMLButtonElement).disabled = true;
          document.querySelector('iframe.tds')?.remove();
          const f = document.createElement('iframe'); f.className = 'tds'; f.title = '3-D Secure challenge'; f.src = `/frames/3ds.html?last4=${n.slice(-4)}&amount=${encodeURIComponent(qs.get('amount') || '')}`;
          $('#root').appendChild(f); window.parent.postMessage({ type: 'parimipractice:frame-height', height: 560 }, location.origin);
          const onMsg = (ev: MessageEvent) => {
            if (ev.source !== f.contentWindow || ev.data?.type !== 'parimipractice:3ds-result') return;
            window.removeEventListener('message', onMsg); setTimeout(() => { f.remove(); window.parent.postMessage({ type: 'parimipractice:frame-height', height: 230 }, location.origin); }, 400); ($('#auth') as HTMLButtonElement).disabled = false;
            if (ev.data.ok) authorize();
            else { msg.textContent = '3-D Secure authentication failed. Your card was not charged.'; msg.className = 'err'; window.parent.postMessage({ type: 'parimipractice:payment-declined', reason: '3ds_failed' }, location.origin); }
          };
          window.addEventListener('message', onMsg); return;
        }
        authorize();
      }, 700 + Math.random() * 1500);
    };
  }, 900 + Math.random() * 1600);
}

if (page === 'summary') {
  const id = qs.get('id') || ''; const token = localStorage.getItem('parimipractice.token');
  const root = $('#root');
  if (!token) { root.innerHTML = '<p class="err">Sign in to ParimiPractice first, then open the summary again.</p>'; }
  else fetch(`/api/visit-summaries/${encodeURIComponent(id)}`, { headers: { authorization: 'Bearer ' + token, 'x-parimipractice-latency': 'on' } }).then(async (r) => {
    const d = await r.json(); if (!r.ok) { root.innerHTML = `<p class="err">${esc(d.message || 'Could not load the summary.')}</p>`; return; }
    document.title = `Visit summary · ${d.patient_name}`;
    const allergies = JSON.parse(d.allergies || '[]'); const meds = JSON.parse(d.meds || '[]'); const v = d.vitals;
    const rows: [string, string][] = [['Patient', `${d.patient_name} (${d.mrn})`], ['Date of birth', d.dob], ['Visit', `${new Date(d.start).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })} · ${d.type}`], ['Provider', `${d.provider_name}, ${d.title} (${d.specialty})`], ['Location', `${d.clinic_name}, ${d.address}, ${d.city}, ${d.state}`], ['Reason', d.reason], ['Vitals', `BP ${v.bp} · HR ${v.hr} · Temp ${v.temp}°F · SpO2 ${v.spo2}%`], ['Allergies', allergies.join(', ') || 'None known'], ['Medications', meds.join(', ') || 'None'], ['Assessment', d.diagnoses.join('; ')], ['Plan', d.plan.join('; ')]];
    root.innerHTML = `<div class="head"><div><h1>After-visit summary</h1><p class="muted">${esc(d.id)} · generated ${new Date().toLocaleString()}</p></div><div class="row"><button class="btn" id="pdf">Download PDF</button><button class="btn sec" id="csv">Download CSV</button><button class="btn sec" id="print">Print</button></div></div>
      <table>${rows.map(([k, val]) => `<tr><th>${k}</th><td>${esc(val)}</td></tr>`).join('')}</table>`;
    const dl = (blob: Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 500); };
    $('#csv').onclick = () => dl(new Blob([['field,value', ...rows.map(([k, val]) => `"${k}","${String(val).replace(/"/g, '""')}"`)].join('\r\n')], { type: 'text/csv' }), `parimipractice-visit-summary-${d.id}.csv`);
    $('#pdf').onclick = () => dl(makePdf(['ParimiPractice - After-visit summary', 'FICTIONAL TRAINING DOCUMENT - not a real medical record', `Appointment ID: ${d.id}`, '', ...rows.map(([k, val]) => `${k}: ${val}`)]), `parimipractice-visit-summary-${d.id}.pdf`);
    $('#print').onclick = () => window.print();
    // "Ask the visit assistant": answer streamed over Server-Sent Events (EventSource), chunk by chunk over ~3-6 s.
    root.insertAdjacentHTML('beforeend', `<section class="assistant" aria-labelledby="asst-h"><h2 id="asst-h">Ask the visit assistant</h2>
      <div class="row" role="group" aria-label="Suggested questions"><button type="button" class="btn sec chip" data-q="What medicines should I take?">What medicines should I take?</button><button type="button" class="btn sec chip" data-q="When are my next labs?">When are my next labs?</button><button type="button" class="btn sec chip" data-q="When is my follow-up visit?">When is my follow-up visit?</button></div>
      <form id="askform" class="row" style="align-items:flex-end;margin-top:10px"><div class="f" style="flex:1;margin:0"><label for="askq">Your question</label><input id="askq" name="q" value="Summarize my visit" maxlength="300"></div><button class="btn" id="askbtn" type="submit">Ask</button><button class="btn sec" id="askstop" type="button" hidden>Stop</button></form>
      <p id="askstatus" role="status" aria-live="polite" class="muted" style="margin:10px 0 4px">Ready</p>
      <div id="askanswer" class="answer" role="region" aria-label="Assistant answer" aria-live="polite" aria-busy="false"></div></section>`);
    let es: EventSource | null = null;
    const status = $('#askstatus'), answer = $('#askanswer'), btn = $('#askbtn') as HTMLButtonElement, stop = $('#askstop') as HTMLButtonElement;
    const finish = (text: string, ok: boolean) => { es?.close(); es = null; status.textContent = text; status.className = ok ? 'ok' : 'err'; answer.setAttribute('aria-busy', 'false'); btn.disabled = false; stop.hidden = true; answer.classList.remove('streaming'); };
    const ask = (q: string) => {
      es?.close(); answer.textContent = ''; answer.setAttribute('aria-busy', 'true'); answer.classList.add('streaming'); btn.disabled = true; stop.hidden = false; status.className = 'muted'; status.textContent = 'Thinking…';
      let chaos: any = {}; try { chaos = JSON.parse(localStorage.getItem('parimipractice.chaos') || '{}'); } catch { /* defaults */ }
      const p = new URLSearchParams({ visit: id, q, access_token: token || '', latency: chaos.latency === false || qs.get('latency') === 'off' ? 'off' : 'on', chaos: chaos.on ? 'on' : 'off' });
      if (qs.get('streamMs')) p.set('ms', qs.get('streamMs')!);
      if (qs.get('streamFail') === '1') p.set('fail', '1');
      es = new EventSource(`/api/assistant/stream?${p}`);
      let got = 0;
      es.addEventListener('start', () => { status.textContent = 'Answering…'; });
      es.addEventListener('token', (ev) => { const m = JSON.parse((ev as MessageEvent).data); answer.append(document.createTextNode(m.text)); got++; status.textContent = 'Answering…'; });
      es.addEventListener('done', (ev) => { const m = JSON.parse((ev as MessageEvent).data); if (answer.textContent !== m.text) answer.textContent = m.text; finish('Done', true); });
      es.addEventListener('failed', (ev) => { const m = JSON.parse((ev as MessageEvent).data); finish(`Stopped: ${m.message}`, false); });
      es.onerror = () => { if (es && es.readyState !== EventSource.OPEN) finish(got ? 'Connection lost before the answer finished. Ask again.' : 'The assistant is unavailable right now. Try again.', false); };
    };
    ($('#askform') as HTMLFormElement).onsubmit = (e) => { e.preventDefault(); ask(($('#askq') as HTMLInputElement).value.trim() || 'Summarize my visit'); };
    document.querySelectorAll<HTMLButtonElement>('.chip').forEach((b) => (b.onclick = () => { ($('#askq') as HTMLInputElement).value = b.dataset.q!; ask(b.dataset.q!); }));
    stop.onclick = () => finish('Stopped', false);
  }).catch(() => (root.innerHTML = '<p class="err">Network error.</p>'));
}

/** Minimal single-page PDF writer (Helvetica text), so the download is a real PDF without a library. */
function makePdf(lines: string[]): Blob {
  const wrap: string[] = []; lines.forEach((l) => { const s = l.replace(/[^\x20-\x7E]/g, '-'); if (!s) { wrap.push(''); return; } for (let i = 0; i < s.length; i += 90) wrap.push(s.slice(i, i + 90)); });
  const escP = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const content = `BT /F1 11 Tf 50 790 Td 15 TL ${wrap.map((l, i) => (i === 0 ? `/F1 16 Tf (${escP(l)}) Tj /F1 11 Tf T*` : `(${escP(l)}) Tj T*`)).join(' ')} ET`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let out = '%PDF-1.4\n'; const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length; out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([out], { type: 'application/pdf' });
}

if (page === '3ds') {
  const last4 = (qs.get('last4') || '3220').replace(/\D/g, '').slice(-4); const amount = Number(qs.get('amount') || 0);
  $('#root').innerHTML = `<div class="sk"></div><div class="sk" style="width:70%"></div><p class="muted">Contacting your bank…</p>`;
  setTimeout(() => {
    $('#root').innerHTML = `<div class="bank" aria-hidden="true">🏦 ParimiPractice Test Bank</div><h1>Confirm your payment</h1>
      <p class="muted">${amount ? `${money(amount)} to ParimiPractice · ` : ''}card ending ${esc(last4)}. This is a simulated 3-D Secure check; no real bank is contacted.</p>
      <div class="row"><button class="btn" id="ok">Complete authentication</button><button class="btn sec" id="no">Fail authentication</button></div><p id="m" role="status" class="muted"></p>`;
    const send = (ok: boolean) => { ($('#ok') as HTMLButtonElement).disabled = true; ($('#no') as HTMLButtonElement).disabled = true; $('#m').textContent = ok ? 'Authenticated. Returning to the merchant…' : 'Authentication failed. Returning to the merchant…'; $('#m').className = ok ? 'ok' : 'err';
      setTimeout(() => window.parent.postMessage({ type: 'parimipractice:3ds-result', ok }, location.origin), 500); };
    $('#ok').onclick = () => send(true); $('#no').onclick = () => send(false);
  }, 600 + Math.random() * 900);
}

if (page === 'telehealth') {
  const provider = qs.get('provider') || 'your provider';
  $('#root').innerHTML = `<div class="room"><h1>Telehealth room</h1>
    <div class="stage" aria-label="Video stage" role="img"><div><b>${esc(provider)}</b><br><span id="q">Connection quality: Good</span></div><div class="self" aria-hidden="true">You</div></div>
    <p role="status" id="st" class="muted">Connected · encrypted (simulated)</p>
    <div class="row"><button class="btn sec" id="mic" aria-pressed="false">Mute microphone</button><button class="btn sec" id="cam" aria-pressed="false">Turn camera off</button></div>
    <h2>Chat</h2><div class="chat" role="log" aria-label="Visit chat" id="log"></div>
    <form id="f" class="row" style="align-items:flex-end"><div class="f" style="flex:1;margin:0"><label for="msg">Message ${esc(provider)}</label><input id="msg" autocomplete="off"></div><button class="btn">Send</button></form></div>`;
  const log = $('#log'); const add = (who: string, text: string) => { const p = document.createElement('p'); p.innerHTML = `<b>${esc(who)}:</b> ${esc(text)}`; log.appendChild(p); log.scrollTop = log.scrollHeight; };
  add(provider, 'Hi! I can see and hear you. How are you feeling today?');
  const toggle = (id: string, on: string, what: string) => { const b = $(id); const pressed = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(pressed)); $('#st').textContent = pressed ? `${on}` : `${what} back on`; };
  $('#mic').onclick = () => toggle('#mic', 'Microphone muted', 'Microphone');
  $('#cam').onclick = () => toggle('#cam', 'Camera off', 'Camera');
  ($('#f') as HTMLFormElement).onsubmit = (e) => { e.preventDefault(); const i = $('#msg') as HTMLInputElement; const v = i.value.trim(); if (!v) return; add('You', v); i.value = '';
    setTimeout(() => add(provider, 'Thanks, noted. I will add that to your visit summary.'), 1200); };
  window.parent.postMessage({ type: 'parimipractice:telehealth-ready' }, location.origin);
}

if (page === 'oauth') {
  // Fictional third-party sign-in popup (OAuth-style): opened by "Connect pharmacy", answers the opener by postMessage, then closes.
  const state = qs.get('state') || ''; const client = qs.get('client_id') || 'parimipractice';
  document.title = 'RxLink Pharmacy · Sign in';
  $('#root').innerHTML = `<div class="bank" aria-hidden="true">💊 RxLink Pharmacy Network</div><h1>Sign in to RxLink</h1>
    <p class="muted"><b>ParimiPractice</b> (${esc(client)}) wants to see your prescription fills and send refill requests to your RxLink pharmacy.</p>
    <form id="f"><div class="f"><label for="em">RxLink email</label><input id="em" type="email" autocomplete="username"></div><div class="f"><label for="pw">RxLink password</label><input id="pw" type="password" autocomplete="current-password"></div>
    <p id="e" role="alert" class="err"></p><div class="row"><button class="btn" id="allow">Allow access</button><button class="btn sec" type="button" id="deny">Cancel</button></div></form>
    <p class="muted" style="font-size:12px">Training sandbox: any email and password work. Nothing leaves ParimiPractice.</p>`;
  const reply = (data: any) => { if (window.opener) window.opener.postMessage({ type: 'parimipractice:oauth-result', state, ...data }, location.origin); setTimeout(() => window.close(), 300); };
  ($('#f') as HTMLFormElement).onsubmit = (e) => { e.preventDefault(); const em = ($('#em') as HTMLInputElement).value.trim(); const pw = ($('#pw') as HTMLInputElement).value;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em) || !pw) { $('#e').textContent = 'Enter your RxLink email and password.'; return; }
    ($('#allow') as HTMLButtonElement).disabled = true; $('#allow').textContent = 'Connecting…';
    setTimeout(() => reply({ ok: true, code: 'rx_' + Math.random().toString(36).slice(2, 12), account: em }), 600); };
  $('#deny').onclick = () => reply({ ok: false, error: 'access_denied' });
}
