// Web components. Open shadow roots (Playwright pierces them), nested shadow roots, and one CLOSED root.
const base = `:host{all:initial;display:block;font:14px/1.5 "Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif;color:#0b1f33}
button{font:inherit;cursor:pointer}.btn{border:1px solid #0e7c86;background:#0e7c86;color:#fff;border-radius:10px;padding:8px 14px;font-weight:600}
.btn.sec{background:#fff;color:#0e7c86}.btn:focus-visible{outline:3px solid #7cc4ca;outline-offset:2px}.muted{color:var(--muted,#6b7d90)}.chip{display:inline-block;padding:2px 8px;border-radius:999px;background:#eef2f6;font-size:11.5px;font-weight:700;color:#41556b;margin:2px 4px 2px 0}`;
const escH = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** <cx-provider-card> — open shadow root; dispatches a composed "book" event. */
class ProviderCard extends HTMLElement {
  static get observedAttributes() { return ['data-provider']; }
  constructor() { super(); this.attachShadow({ mode: 'open' }); }
  connectedCallback() { this.render(); }
  attributeChangedCallback() { this.render(); }
  render() {
    const p = JSON.parse(this.getAttribute('data-provider') || '{}'); if (!p.id) return;
    const hue = [...p.id].reduce((a: number, c: string) => a + c.charCodeAt(0), 0) * 37 % 360;
    this.shadowRoot!.innerHTML = `<style>${base}.card{display:flex;gap:16px;padding:16px;border:1px solid #dfe6ee;border-radius:14px;background:#fff;box-shadow:0 1px 2px rgba(11,31,51,.05)}
      .av{width:64px;height:64px;border-radius:50%;flex:none;display:grid;place-items:center;font-weight:800;color:#fff;font-size:20px;background:hsl(${hue} 45% var(--av-l,42%))}
      .main{flex:1;min-width:0}h3{margin:0;font-size:16px}.spec{color:#0a5f67;font-weight:600}.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px}
      .side{display:flex;flex-direction:column;gap:8px;align-items:flex-end;justify-content:space-between}.star{color:#b45309;font-weight:700}.no{color:#c2410c;font-weight:600;font-size:12.5px}
      @media (max-width:560px){.card{flex-wrap:wrap}.side{align-items:flex-start;flex-direction:row;width:100%}}</style>
      <article class="card" part="card" aria-label="${escH(p.name)}, ${escH(p.specialty)}">
        <div class="av" aria-hidden="true">${escH(p.name.split(' ').map((x: string) => x[0]).join('').slice(0, 2))}</div>
        <div class="main"><h3>${escH(p.name)}, ${escH(p.title)}</h3><div class="spec">${escH(p.specialty)}</div>
          <div class="muted">${escH(p.clinic_name)} · ${escH(p.city)}, ${escH(p.state)}</div>
          <div class="row"><span class="chip">${escH(p.languages)}</span>${p.virtual ? '<span class="chip">Video visits</span>' : ''}<span class="chip">${escH(p.clinic_type)}</span></div></div>
        <div class="side"><span class="star" aria-label="Rated ${p.rating} out of 5">★ ${p.rating} <span class="muted">(${p.reviews})</span></span>
          ${p.accepting ? `<button class="btn" part="book-button">Book</button>` : `<span class="no">Not accepting new patients</span>`}</div>
      </article>`;
    this.shadowRoot!.querySelector('button')?.addEventListener('click', () => this.dispatchEvent(new CustomEvent('book', { detail: p, bubbles: true, composed: true })));
  }
}

/** <cx-select> — custom listbox in an open shadow root (keyboard: arrows / Enter / Escape). */
class CxSelect extends HTMLElement {
  private open = false; private active = 0; value = '';
  constructor() { super(); this.attachShadow({ mode: 'open' }); }
  get options(): string[] { return JSON.parse(this.getAttribute('options') || '[]'); }
  connectedCallback() { this.value = this.getAttribute('value') || ''; this.render(); }
  render() {
    const label = this.getAttribute('label') || 'Select'; const opts = this.options;
    this.shadowRoot!.innerHTML = `<style>${base}:host{position:relative;min-width:200px}.lbl{font-weight:600;font-size:12.5px;color:#41556b;display:block;margin-bottom:6px}
      .trigger{width:100%;text-align:left;border:1px solid #cbd6e1;border-radius:10px;padding:9px 12px;background:#fff;min-height:40px;display:flex;justify-content:space-between}
      ul{position:absolute;left:0;right:0;top:100%;margin:4px 0 0;padding:4px;list-style:none;background:#fff;border:1px solid #dfe6ee;border-radius:10px;box-shadow:0 8px 24px rgba(11,31,51,.12);max-height:260px;overflow:auto;z-index:40}
      li{padding:8px 10px;border-radius:8px;cursor:pointer}li[aria-selected=true],li.act{background:#e6f4f5}</style>
      <span class="lbl" id="l">${escH(label)}</span>
      <button class="trigger" role="combobox" aria-haspopup="listbox" aria-expanded="${this.open}" aria-labelledby="l" aria-controls="lb"><span>${escH(this.value || 'All')}</span><span aria-hidden="true">▾</span></button>
      ${this.open ? `<ul role="listbox" id="lb" aria-labelledby="l">${['All', ...opts].map((o, i) => `<li role="option" data-v="${escH(o)}" class="${i === this.active ? 'act' : ''}" aria-selected="${(this.value || 'All') === o}">${escH(o)}</li>`).join('')}</ul>` : ''}`;
    const trig = this.shadowRoot!.querySelector('button')!;
    trig.onclick = () => { this.open = !this.open; this.render(); (this.shadowRoot!.querySelector('button') as HTMLElement).focus(); };
    trig.onkeydown = (e) => {
      const all = ['All', ...opts];
      if (e.key === 'ArrowDown') { e.preventDefault(); if (!this.open) this.open = true; else this.active = Math.min(all.length - 1, this.active + 1); this.render(); (this.shadowRoot!.querySelector('button') as HTMLElement).focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); this.active = Math.max(0, this.active - 1); this.render(); (this.shadowRoot!.querySelector('button') as HTMLElement).focus(); }
      if (e.key === 'Enter' && this.open) { e.preventDefault(); this.choose(all[this.active]); }
      if (e.key === 'Escape') { this.open = false; this.render(); }
    };
    this.shadowRoot!.querySelectorAll('li').forEach((li) => (li.onclick = () => this.choose((li as HTMLElement).dataset.v!)));
  }
  choose(v: string) { this.value = v === 'All' ? '' : v; this.open = false; this.render(); this.dispatchEvent(new CustomEvent('change', { detail: this.value, bubbles: true, composed: true })); }
}

/** Clinical widgets in open shadow roots. */
class Vitals extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: 'open' }); }
  set data(v: any) { this.render(v); }
  render(v: any) {
    const items = [['Blood pressure', v.bp, 'mmHg'], ['Heart rate', v.hr, 'bpm'], ['Temperature', v.temp, '°F'], ['SpO₂', v.spo2, '%'], ['Weight', v.weightLb, 'lb'], ['Height', v.heightIn, 'in']];
    this.shadowRoot!.innerHTML = `<style>${base}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.v{border:1px solid #dfe6ee;border-radius:10px;padding:10px 12px}.v b{display:block;font-size:20px}.v span{font-size:12px;color:var(--muted,#6b7d90)}h3{margin:0 0 10px;font-size:15px}</style>
      <section aria-label="Vitals"><h3>Vitals <span class="muted" style="font-weight:400;font-size:12px">taken ${new Date(v.takenAt).toLocaleString('en-US', { hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric' })}</span></h3>
      <div class="g">${items.map(([l, val, u]) => `<div class="v" data-vital="${escH(l)}"><span>${l}</span><b>${escH(val)} <small style="font-size:12px;color:var(--muted,#6b7d90)">${u}</small></b></div>`).join('')}</div></section>`;
  }
}
class AllergyList extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: 'open' }); }
  set items(a: string[]) {
    this.shadowRoot!.innerHTML = `<style>${base}h3{margin:0 0 10px;font-size:15px}.a{display:inline-flex;gap:6px;align-items:center;background:#fdeee7;color:#9a3412;border-radius:999px;padding:4px 10px;font-weight:700;font-size:12.5px;margin:0 6px 6px 0}</style>
      <section aria-label="Allergies"><h3>Allergies</h3>${a.length ? `<ul role="list" style="margin:0;padding:0;list-style:none">${a.map((x) => `<li class="a" role="listitem">⚠ ${escH(x)}</li>`).join('')}</ul>` : '<p class="muted" style="margin:0">No known allergies</p>'}</section>`;
  }
}
/** <cx-med-list> contains <cx-med-item> children, each with its OWN shadow root (nested shadow DOM). */
class MedList extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: 'open' }); }
  set items(a: string[]) {
    this.shadowRoot!.innerHTML = `<style>${base}h3{margin:0 0 10px;font-size:15px}</style><section aria-label="Medications"><h3>Active medications</h3><div role="list"></div></section>`;
    const list = this.shadowRoot!.querySelector('[role=list]')!;
    if (!a.length) list.innerHTML = '<p class="muted" style="margin:0">None on file</p>';
    a.forEach((m) => { const it = document.createElement('cx-med-item'); it.setAttribute('role', 'listitem'); it.setAttribute('name', m); list.appendChild(it); });
  }
}
class MedItem extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: 'open' }); }
  connectedCallback() {
    const n = this.getAttribute('name') || '';
    this.shadowRoot!.innerHTML = `<style>${base}.m{display:flex;justify-content:space-between;align-items:center;border:1px solid #dfe6ee;border-radius:10px;padding:8px 12px;margin-bottom:8px}</style><div class="m"><span><b>${escH(n)}</b></span><button class="btn sec" aria-label="Mark ${escH(n)} reviewed">Reviewed</button></div>`;
    const b = this.shadowRoot!.querySelector('button')!; b.onclick = () => { b.textContent = '✓ Reviewed'; b.disabled = true; };
  }
}

/** <cx-toggle> (open shadow) used inside <cx-preferences> (open shadow) → nested shadow roots. */
class Toggle extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: 'open' }); }
  get checked() { return this.hasAttribute('checked'); }
  connectedCallback() { this.render(); }
  render() {
    const on = this.checked;
    this.shadowRoot!.innerHTML = `<style>${base}:host{display:flex}button{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;border:0;background:none;padding:10px 0;text-align:left}
      .t{width:40px;height:22px;border-radius:999px;background:${on ? '#0e7c86' : '#cbd6e1'};position:relative;flex:none;transition:.15s}.t::after{content:"";position:absolute;top:3px;left:${on ? 21 : 3}px;width:16px;height:16px;border-radius:50%;background:#fff;transition:.15s}</style>
      <button role="switch" aria-checked="${on}"><span>${escH(this.getAttribute('label'))}<br><small class="muted">${escH(this.getAttribute('hint') || '')}</small></span><span class="t" aria-hidden="true"></span></button>`;
    this.shadowRoot!.querySelector('button')!.onclick = () => { this.toggleAttribute('checked'); this.render(); this.dispatchEvent(new CustomEvent('toggle', { detail: { name: this.getAttribute('name'), checked: this.checked }, bubbles: true, composed: true })); };
  }
}
class Preferences extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: 'open' }); }
  connectedCallback() {
    const saved = JSON.parse(localStorage.getItem('parimipractice.prefs') || '{"email":true,"sms":false,"reminders":true}');
    this.shadowRoot!.innerHTML = `<style>${base}.c{border:1px solid #dfe6ee;border-radius:12px;padding:6px 18px 16px;background:#fff}h3{margin:12px 0 4px;font-size:15px}hr{border:0;border-top:1px solid #eef2f6;margin:0}.st{margin-left:10px;color:#15803d;font-weight:600}</style>
      <section class="c" aria-label="Notification preferences"><h3>Notifications</h3>
      <cx-toggle name="email" label="Email notifications" hint="Appointment updates and new messages" ${saved.email ? 'checked' : ''}></cx-toggle><hr>
      <cx-toggle name="sms" label="Text message alerts" hint="Standard message rates apply (fictional)" ${saved.sms ? 'checked' : ''}></cx-toggle><hr>
      <cx-toggle name="reminders" label="Visit reminders" hint="24 hours before each visit" ${saved.reminders ? 'checked' : ''}></cx-toggle>
      <div style="margin-top:12px"><button class="btn">Save preferences</button><span class="st" role="status"></span></div></section>`;
    this.shadowRoot!.querySelector('.btn')!.addEventListener('click', () => {
      const vals: any = {}; this.shadowRoot!.querySelectorAll('cx-toggle').forEach((t: any) => (vals[t.getAttribute('name')] = t.checked));
      const st = this.shadowRoot!.querySelector('.st')!; st.textContent = 'Saving…';
      setTimeout(() => { localStorage.setItem('parimipractice.prefs', JSON.stringify(vals)); st.textContent = 'Preferences saved ✓'; this.dispatchEvent(new CustomEvent('saved', { detail: vals, bubbles: true, composed: true })); }, 600 + Math.random() * 1400);
    });
  }
}

/** <cx-sign-pin> — CLOSED shadow root. Locators cannot reach inside; focus the host and type with the keyboard. */
class SignPin extends HTMLElement {
  #root: ShadowRoot; #input!: HTMLInputElement;
  constructor() { super(); this.#root = this.attachShadow({ mode: shadowMode(), delegatesFocus: true }); }
  get value() { return this.#input?.value ?? ''; }
  connectedCallback() {
    this.setAttribute('tabindex', '0'); if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'E-signature PIN (secure field)');
    this.#root.innerHTML = `<style>${base}.w{display:flex;align-items:center;gap:10px;border:1px solid #cbd6e1;border-radius:10px;padding:8px 12px;background:#f8fbfc}
      input{border:0;background:transparent;font-size:20px;letter-spacing:10px;width:120px;outline:none}.lock{font-size:12px;color:#0a5f67;font-weight:700}</style>
      <div class="w"><span class="lock">🔒 SECURE</span><input type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="••••"></div>`;
    this.#input = this.#root.querySelector('input')!;
    this.#input.addEventListener('input', () => { this.#input.value = this.#input.value.replace(/\D/g, '').slice(0, 4); this.dispatchEvent(new CustomEvent('pin-input', { detail: { length: this.#input.value.length }, bubbles: true })); });
  }
}


/** Test-build switch: ?shadow=open makes the CLOSED components attach OPEN roots (the "test build" option from Section 4). */
function shadowMode(): ShadowRootMode { try { return new URLSearchParams(location.search).get('shadow') === 'open' || localStorage.getItem('parimipractice.shadow') === 'open' ? 'open' : 'closed'; } catch { return 'closed'; } }

/** <cx-button variant="primary|secondary|danger"> — a real <button> inside an open shadow root; the slot is its accessible name. */
class CxButton extends HTMLElement {
  static get observedAttributes() { return ['disabled', 'variant']; }
  constructor() { super(); this.attachShadow({ mode: 'open' }); }
  connectedCallback() { this.render(); }
  attributeChangedCallback() { if (this.shadowRoot!.innerHTML) this.render(); }
  render() {
    const v = this.getAttribute('variant') || 'primary';
    this.shadowRoot!.innerHTML = `<style>${base}:host{display:inline-block}.btn.secondary{background:#fff;color:#0e7c86}.btn.danger{background:#c2410c;border-color:#c2410c}.btn[disabled]{opacity:.5;cursor:not-allowed}</style><button part="button" class="btn ${v}" ${this.hasAttribute('disabled') ? 'disabled' : ''}><slot></slot></button>`;
  }
}

/** <cx-dialog heading="…"> — modal dialog rendered inside an open shadow root. open()/close(); fires 'confirm' and 'cancel'. */
class CxDialog extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: 'open' }); }
  connectedCallback() { this.render(); }
  render() {
    const open = this.hasAttribute('open');
    this.shadowRoot!.innerHTML = `<style>${base}:host{display:contents}.back{position:fixed;inset:0;background:rgba(11,31,51,.5);display:grid;place-items:center;z-index:85}.p{background:#fff;border-radius:16px;padding:22px;width:420px;max-width:calc(100vw - 30px);box-shadow:0 30px 80px rgba(0,0,0,.3)}h2{margin:0 0 8px;font-size:18px}.row{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}</style>
      ${open ? `<div class="back" part="backdrop"><div class="p" role="dialog" aria-modal="true" aria-labelledby="h"><h2 id="h">${(this.getAttribute('heading') || 'Dialog').replace(/</g, '&lt;')}</h2><slot></slot><div class="row"><button class="btn sec" data-a="cancel">${this.getAttribute('cancel-label') || 'Cancel'}</button><button class="btn" data-a="confirm">${this.getAttribute('confirm-label') || 'Confirm'}</button></div></div></div>` : ''}`;
    this.shadowRoot!.querySelectorAll<HTMLButtonElement>('button[data-a]').forEach((b) => (b.onclick = () => { const a = b.dataset.a!; this.close(); this.dispatchEvent(new CustomEvent(a, { bubbles: true, composed: true })); }));
    if (open) (this.shadowRoot!.querySelector('button[data-a=cancel]') as HTMLElement)?.focus();
  }
  #esc: ((e: KeyboardEvent) => void) | null = null;
  open() { this.setAttribute('open', ''); this.render(); this.#esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { this.close(); this.dispatchEvent(new CustomEvent('cancel', { bubbles: true, composed: true })); } }; document.addEventListener('keydown', this.#esc); }
  close() { if (this.#esc) document.removeEventListener('keydown', this.#esc); this.#esc = null; this.removeAttribute('open'); this.render(); }
}

/** <cx-consent-signature form="…"> — third-party style e-consent widget in a CLOSED shadow root (open with ?shadow=open).
 * Keyboard path: Tab into it (delegatesFocus), type the full name, Tab, Space to tick "I agree", Tab, Enter on "Sign". Fires 'signed' {name}. */
class ConsentSignature extends HTMLElement {
  #root: ShadowRoot;
  constructor() { super(); this.#root = this.attachShadow({ mode: shadowMode(), delegatesFocus: true }); }
  connectedCallback() {
    if (!this.hasAttribute('role')) this.setAttribute('role', 'group');
    if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'Signature (secure widget)');
    this.setAttribute('tabindex', '0');
    this.#root.innerHTML = `<style>${base}.w{border:1px dashed #94a3b8;border-radius:12px;padding:14px;background:#fbfdff;display:flex;flex-direction:column;gap:10px}.v{font-size:11px;color:#64748b;letter-spacing:.4px;text-transform:uppercase}
      input[type=text]{border:0;border-bottom:2px solid #0b1f33;font:italic 22px Georgia,serif;padding:4px 2px;background:transparent;outline:none}input[type=text]:focus{border-color:#0e7c86}.row{display:flex;gap:10px;align-items:center}.err{color:#c2410c;font-size:13px}</style>
      <div class="w"><span class="v">SignRight™ e-consent · secure frame</span><input type="text" placeholder="Type your full name" aria-label="Full name" autocomplete="off"><label class="row"><input type="checkbox"> I agree to the terms above</label><div class="row"><button class="btn">Sign</button><span class="err"></span></div></div>`;
    const name = this.#root.querySelector('input[type=text]') as HTMLInputElement, agree = this.#root.querySelector('input[type=checkbox]') as HTMLInputElement, err = this.#root.querySelector('.err') as HTMLElement;
    (this.#root.querySelector('button') as HTMLButtonElement).onclick = () => {
      if (name.value.trim().split(/\s+/).length < 2) { err.textContent = 'Type your first and last name.'; return; }
      if (!agree.checked) { err.textContent = 'Tick “I agree” to sign.'; return; }
      err.textContent = ''; this.dispatchEvent(new CustomEvent('signed', { detail: { name: name.value.trim() }, bubbles: true, composed: true }));
    };
  }
}

customElements.define('cx-button', CxButton);
customElements.define('cx-dialog', CxDialog);
customElements.define('cx-consent-signature', ConsentSignature);
customElements.define('cx-provider-card', ProviderCard);
customElements.define('cx-select', CxSelect);
customElements.define('cx-vitals', Vitals);
customElements.define('cx-allergy-list', AllergyList);
customElements.define('cx-med-list', MedList);
customElements.define('cx-med-item', MedItem);
customElements.define('cx-toggle', Toggle);
customElements.define('cx-preferences', Preferences);
customElements.define('cx-sign-pin', SignPin);
