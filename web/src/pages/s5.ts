// Section 5 pages: pre-visit intake (beforeunload + in-app leave guard, camera/microphone check), documents (multi-file upload
// with real XHR progress, drop zone, type/size errors) and admin claims (CSV export whose totals match the API).
import { cx, esc, $, R, api, session, toast, load, money, fmtDate, downloadCsv, chaos } from '../core';
import { addRoute, onLeave, setLeaveGuard } from '../app';

// ---------- Pre-visit intake ----------
addRoute({ path: '/patient/intake', roles: ['patient'], title: 'Pre-visit intake', nav: { section: 'nav.sec.care', icon: 'list' }, render: (el) => {
  const ids = R('form', 'reason', 'meds', 'smoke', 'save', 'st', 'cam', 'camst', 'video', 'pain');
  el.innerHTML = `<div class="${cx('grid g21')}"><form class="${cx('card pad stack')}" id="${ids.form}" aria-labelledby="${ids.form}h" novalidate><h2 id="${ids.form}h">Pre-visit intake</h2>
      <p class="${cx('muted small')}" style="margin:0">Takes about 2 minutes. If you leave with unsaved answers, we will ask first.</p>
      <div class="${cx('field')}"><label for="${ids.reason}">Reason for visit</label><textarea class="${cx('textarea')}" id="${ids.reason}" maxlength="500" required></textarea></div>
      <fieldset style="border:0;padding:0;margin:0"><legend class="${cx('lbl')}">Symptoms</legend><div class="${cx('row')}">${['Fever', 'Cough', 'Headache', 'Fatigue', 'Shortness of breath'].map((s) => `<label><input type="checkbox" name="sym" value="${s}"> ${s}</label>`).join('')}</div></fieldset>
      <div class="${cx('field')}"><label for="${ids.pain}">Pain level (0–10)</label><input class="${cx('input')}" id="${ids.pain}" type="number" min="0" max="10" step="1" value="0" style="max-width:120px"></div>
      <div class="${cx('field')}"><label for="${ids.meds}">Medications you take</label><input class="${cx('input')}" id="${ids.meds}" autocomplete="off"></div>
      <fieldset style="border:0;padding:0;margin:0"><legend class="${cx('lbl')}">Do you smoke?</legend><div class="${cx('row')}" id="${ids.smoke}"><label><input type="radio" name="smoke" value="No" checked> No</label><label><input type="radio" name="smoke" value="Yes"> Yes</label></div></fieldset>
      <div class="${cx('row')}"><button class="${cx('btn primary')}" id="${ids.save}">Save intake</button><a class="${cx('btn')}" href="#/patient/home">Cancel</a></div>
      <p role="status" aria-label="Intake status" data-testid="intake-status" id="${ids.st}">No changes yet</p></form>
    <section class="${cx('card pad stack')}" aria-labelledby="${ids.cam}h"><h2 id="${ids.cam}h">Video visit device check</h2><p class="${cx('muted small')}" style="margin:0">Checks that your browser can use your camera and microphone. Nothing is recorded or sent.</p>
      <button type="button" class="${cx('btn')}" id="${ids.cam}">Test camera and microphone</button><video id="${ids.video}" muted playsinline style="width:100%;max-height:160px;border-radius:10px;background:#0b1f33" hidden aria-label="Camera preview"></video>
      <p role="status" aria-label="Device check" data-testid="device-check" id="${ids.camst}">Not tested yet</p></section></div>`;
  let dirty = false;
  const setDirty = (v: boolean) => { dirty = v; $(ids.st) && ($(ids.st).textContent = v ? 'Unsaved changes' : $(ids.st).textContent); };
  const beforeUnload = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload); onLeave(() => window.removeEventListener('beforeunload', beforeUnload));
  setLeaveGuard(() => !dirty || confirm('You have unsaved intake answers. Leave this page and lose them?'));
  $(ids.form).addEventListener('input', () => setDirty(true)); $(ids.form).addEventListener('change', () => setDirty(true));
  ($(ids.form) as HTMLFormElement).onsubmit = async (e) => {
    e.preventDefault(); const reason = ($(ids.reason) as HTMLTextAreaElement).value.trim();
    if (!reason) { $(ids.st).textContent = 'Tell us the reason for your visit.'; ($(ids.reason) as HTMLElement).focus(); return; }
    const btn = $(ids.save) as HTMLButtonElement; btn.disabled = true;
    try { const r = await api('POST', '/intake', { reason, symptoms: [...el.querySelectorAll<HTMLInputElement>('input[name=sym]:checked')].map((x) => x.value), pain: +($(ids.pain) as HTMLInputElement).value, meds: ($(ids.meds) as HTMLInputElement).value, smoke: (el.querySelector('input[name=smoke]:checked') as HTMLInputElement).value });
      dirty = false; $(ids.st).textContent = `Intake saved · ${r.id}`; toast('Intake saved.'); }
    catch (x: any) { $(ids.st).textContent = x.message; } finally { btn.disabled = false; }
  };
  let stream: MediaStream | null = null; onLeave(() => stream?.getTracks().forEach((t) => t.stop()));
  $(ids.cam).onclick = async () => {
    const out = $(ids.camst); out.textContent = 'Asking for camera and microphone…';
    if (!navigator.mediaDevices?.getUserMedia) { out.textContent = 'This browser cannot use a camera here.'; return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      const v = $(ids.video) as HTMLVideoElement; v.hidden = false; v.srcObject = stream; v.play().catch(() => undefined);
      const cam = stream.getVideoTracks()[0], mic = stream.getAudioTracks()[0];
      out.textContent = `Camera and microphone are working (${cam?.label || 'camera'}; ${mic?.label || 'microphone'}).`;
      setTimeout(() => { stream?.getTracks().forEach((t) => t.stop()); }, 4000);
    } catch (x: any) { out.textContent = x?.name === 'NotAllowedError' ? 'Camera or microphone permission was denied. Allow access in your browser settings to join video visits.' : x?.name === 'NotFoundError' ? 'No camera or microphone was found.' : `Device check failed: ${x?.message || x}`; }
  };
} });

// ---------- Documents ----------
const OK_TYPES = ['application/pdf', 'image/png', 'image/jpeg']; const MAX = 5 * 1024 * 1024;
addRoute({ path: '/patient/documents', roles: ['patient'], title: 'Documents', nav: { section: 'nav.sec.account', icon: 'list' }, render: (el) => {
  const ids = R('drop', 'input', 'queue', 'list', 'errs');
  el.innerHTML = `<div class="${cx('stack')}"><section class="${cx('card pad stack')}" aria-labelledby="${ids.drop}h"><h2 id="${ids.drop}h">Add documents</h2>
      <div class="${cx('drop')}" id="${ids.drop}" role="region" aria-label="Drop files here" data-testid="documents-dropzone"><p style="margin:0 0 8px"><b>Drag and drop</b> files here, or</p>
        <label class="${cx('btn')}" for="${ids.input}">Choose files</label><input id="${ids.input}" type="file" multiple accept="application/pdf,image/png,image/jpeg" aria-label="Upload documents" style="position:absolute;width:1px;height:1px;opacity:0;overflow:hidden">
        <p class="${cx('muted small')}" style="margin:8px 0 0">PDF, JPG or PNG · up to 5 MB each · several at once</p></div>
      <div id="${ids.errs}"></div><ul id="${ids.queue}" aria-label="Upload queue" style="list-style:none;margin:0;padding:0" class="${cx('stack')}"></ul></section>
    <section class="${cx('card')}"><div class="${cx('cardhead')}"><h3>Your documents</h3></div><div class="${cx('pad')}" id="${ids.list}"></div></section></div>`;
  const list = () => load($(ids.list), () => api('GET', '/documents'), (d: any) => {
    $(ids.list).innerHTML = d.items.length ? `<table class="${cx('table')}" aria-label="Your documents"><thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Uploaded</th><th><span class="${cx('muted')}">Actions</span></th></tr></thead><tbody>${d.items.map((x: any) => `<tr data-doc="${esc(x.id)}"><td>${esc(x.name)}<div class="${cx('muted small')}">${esc(x.id)}</div></td><td>${esc(x.mime)}</td><td>${(x.size / 1024).toFixed(1)} KB</td><td>${new Date(x.created_at).toLocaleString()}</td><td><button class="${cx('btn sm')}" data-del="${esc(x.id)}" aria-label="Remove ${esc(x.name)}">Remove</button></td></tr>`).join('')}</tbody></table>` : `<p class="${cx('muted')}">No documents yet.</p>`;
    $(ids.list).querySelectorAll<HTMLButtonElement>('[data-del]').forEach((b) => (b.onclick = async () => { b.disabled = true; try { await api('DELETE', `/documents/${encodeURIComponent(b.dataset.del!)}`); toast('Document removed.'); list(); } catch (x: any) { toast(x.message, 'err'); b.disabled = false; } }));
  }, '');
  const upload = (f: File) => {
    const li = document.createElement('li'); li.setAttribute('aria-label', f.name); li.className = cx('row'); li.style.alignItems = 'center';
    li.innerHTML = `<span style="min-width:180px">${esc(f.name)}</span><progress max="100" value="0" aria-label="Uploading ${esc(f.name)}" style="flex:1"></progress><span class="${cx('small muted')}" role="status">0%</span>`;
    $(ids.queue).appendChild(li); const bar = li.querySelector('progress')!; const st = li.querySelector('[role=status]')!;
    const xhr = new XMLHttpRequest(); xhr.open('POST', '/api/documents');
    xhr.setRequestHeader('authorization', 'Bearer ' + session.token); xhr.setRequestHeader('content-type', f.type); xhr.setRequestHeader('x-filename', encodeURIComponent(f.name));
    xhr.setRequestHeader('x-parimipractice-latency', chaos.latency ? 'on' : 'off');
    let shown = 0; const show = (p: number) => { shown = Math.max(shown, p); bar.value = shown; st.textContent = `${Math.round(shown)}%`; };
    // Small files finish in one tick; ease the bar so the progress is visible (the final 100% waits for the server).
    const ease = window.setInterval(() => { if (shown < 90) show(shown + 7 + Math.random() * 8); }, 120);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) show(Math.min(90, (e.loaded / e.total) * 90)); };
    xhr.onload = () => { clearInterval(ease); let r: any = {}; try { r = JSON.parse(xhr.responseText); } catch { /* ignore */ }
      if (xhr.status === 201) { show(100); st.textContent = 'Uploaded'; li.dataset.state = 'done'; list(); }
      else { st.textContent = r.message || `Upload failed (${xhr.status})`; st.className = cx('err small'); li.dataset.state = 'error'; } };
    xhr.onerror = () => { clearInterval(ease); st.textContent = 'Network error. Try again.'; li.dataset.state = 'error'; };
    xhr.send(f);
  };
  const handle = (files: FileList | File[] | null | undefined) => {
    const errs = $(ids.errs); errs.innerHTML = '';
    for (const f of Array.from(files || [])) {
      if (!OK_TYPES.includes(f.type)) { errs.insertAdjacentHTML('beforeend', `<p class="${cx('err')}" role="alert">“${esc(f.name)}” is not a supported file type. Use PDF, JPG or PNG.</p>`); continue; }
      if (f.size > MAX) { errs.insertAdjacentHTML('beforeend', `<p class="${cx('err')}" role="alert">“${esc(f.name)}” is ${(f.size / 1048576).toFixed(1)} MB. The limit is 5 MB.</p>`); continue; }
      if (!f.size) { errs.insertAdjacentHTML('beforeend', `<p class="${cx('err')}" role="alert">“${esc(f.name)}” is empty.</p>`); continue; }
      upload(f);
    }
  };
  const input = $(ids.input) as HTMLInputElement; input.onchange = () => { handle(input.files); input.value = ''; };
  const z = $(ids.drop); z.ondragover = (e) => { e.preventDefault(); z.classList.add(cx('over')); }; z.ondragleave = () => z.classList.remove(cx('over'));
  z.ondrop = (e) => { e.preventDefault(); z.classList.remove(cx('over')); handle(e.dataTransfer?.files); };
  list();
} });

// ---------- Admin claims ----------
addRoute({ path: '/admin/claims', roles: ['admin'], title: 'Claims', nav: { section: 'nav.sec.ops', icon: 'bill' }, render: (el) => {
  const ids = R('status', 'csv', 'wrap', 'tot');
  el.innerHTML = `<div class="${cx('stack')}"><div class="${cx('card pad row spread')}"><div class="${cx('field')}" style="margin:0"><label for="${ids.status}">Claim status</label><select class="${cx('select')}" id="${ids.status}"><option value="">All</option><option>Paid</option><option>Pending</option><option>Denied</option></select></div>
      <button class="${cx('btn')}" id="${ids.csv}">Export CSV</button></div>
    <section class="${cx('card pad')}" aria-label="Claim totals" id="${ids.tot}" data-testid="claim-totals"></section><div id="${ids.wrap}"></div></div>`;
  let data: any = null;
  const draw = () => load($(ids.wrap), () => api('GET', `/admin/claims${($(ids.status) as HTMLSelectElement).value ? `?status=${($(ids.status) as HTMLSelectElement).value}` : ''}`), (d: any) => {
    data = d; const t = d.totals;
    $(ids.tot).innerHTML = `<div class="${cx('row')}" style="gap:28px"><div><div class="${cx('muted small')}">Claims</div><b data-testid="claims-count">${t.count}</b></div><div><div class="${cx('muted small')}">Billed</div><b data-testid="claims-billed">${money(t.billedCents)}</b></div><div><div class="${cx('muted small')}">Paid by payer</div><b data-testid="claims-paid">${money(t.paidCents)}</b></div><div><div class="${cx('muted small')}">Patient responsibility</div><b data-testid="claims-patient">${money(t.patientCents)}</b></div></div>`;
    $(ids.wrap).innerHTML = `<div class="${cx('card')}"><div class="${cx('tablewrap')}" style="max-height:520px;overflow:auto"><table class="${cx('table')}" aria-label="Claims"><thead><tr><th>Claim</th><th>Service date</th><th>Patient MRN</th><th>Payer</th><th>CPT</th><th>Status</th><th>Billed</th><th>Paid</th></tr></thead><tbody>${d.items.map((c: any) => `<tr><td>${esc(c.id)}</td><td>${fmtDate(c.serviceDate)}</td><td>${esc(c.patientMrn)}</td><td>${esc(c.payer)}</td><td title="${esc(c.description)}">${esc(c.cpt)}</td><td>${esc(c.status)}</td><td>${money(c.billedCents)}</td><td>${money(c.paidCents)}</td></tr>`).join('')}</tbody></table></div></div>`;
  });
  ($(ids.status) as HTMLSelectElement).onchange = draw;
  $(ids.csv).onclick = () => {
    if (!data) return; const f = ($(ids.status) as HTMLSelectElement).value.toLowerCase() || 'all';
    const rows = data.items.map((c: any) => ({ claim_id: c.id, service_date: c.serviceDate, patient_mrn: c.patientMrn, payer: c.payer, cpt: c.cpt, description: c.description, status: c.status, billed_usd: (c.billedCents / 100).toFixed(2), paid_usd: (c.paidCents / 100).toFixed(2), patient_usd: (c.patientCents / 100).toFixed(2) }));
    rows.push({ claim_id: 'TOTAL', service_date: '', patient_mrn: '', payer: '', cpt: '', description: `${data.totals.count} claims`, status: '', billed_usd: (data.totals.billedCents / 100).toFixed(2), paid_usd: (data.totals.paidCents / 100).toFixed(2), patient_usd: (data.totals.patientCents / 100).toFixed(2) });
    downloadCsv(`parimipractice-claims-${f}-${new Date().toISOString().slice(0, 10)}.csv`, rows); toast('Claims CSV downloaded.');
  };
  draw();
} });
