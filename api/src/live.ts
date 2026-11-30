// Live features for Section 3: SSE visit assistant, WebSocket waiting room, eligibility check, 10,000-row directory, audit history.
import { Env, json, sleep } from './http';
import { all, one } from './db';
import { strHash } from './seed';

// ---------- SSE: "Ask the visit assistant" ----------
const enc = new TextEncoder();
function answerFor(q: string, v: any): string {
  const ql = q.toLowerCase(); const name = (v?.patient_name || 'there').split(' ')[0];
  const prov = v ? `${v.provider_name}, ${v.title}` : 'your provider';
  if (/med|pill|prescri|dose/.test(ql)) return `Hi ${name}. At this visit ${prov} asked you to continue your current medications without changes. Take them at the same time each day, and use Refill a prescription in the portal at least five days before you run out. If you notice new side effects, send a secure message to your care team. This is fictional training content, not medical advice.`;
  if (/lab|test|blood|result/.test(ql)) return `Hi ${name}. ${prov} ordered repeat labs in about three months. You can walk in to any ParimiPractice lab, no appointment needed, and fasting is not required for this panel. Results appear under Lab results, usually within two business days, and your care team will message you if anything needs attention. This is fictional training content, not medical advice.`;
  if (/follow|next|appointment|visit/.test(ql)) return `Hi ${name}. Your plan is to follow up with ${prov} in about three months, after your repeat labs. You can book that visit now from Find care, or reply in Messages and the front desk will hold a time for you. Come back sooner if your symptoms change. This is fictional training content, not medical advice.`;
  return `Hi ${name}. Here is a plain-language recap of your visit with ${prov}. Your vitals were in the expected range, you should continue your current medications, repeat your labs in about three months, and follow up in the portal with any questions. Nothing in this summary needs action today. This is fictional training content, not medical advice.`;
}
export function assistantStream(v: any, q: string, opts: { totalMs?: number; fail?: boolean }) {
  const text = answerFor(q, v);
  const words = text.split(/(\s+)/).filter(Boolean);
  const chunks: string[] = []; for (let i = 0; i < words.length; i += 6) chunks.push(words.slice(i, i + 6).join(''));
  const total = opts.totalMs ?? 3000 + Math.random() * 3000; const gap = total / Math.max(1, chunks.length);
  const { readable, writable } = new TransformStream();
  const w = writable.getWriter();
  const send = (event: string, data: unknown, id?: number) => w.write(enc.encode(`${id !== undefined ? `id: ${id}\n` : ''}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  (async () => {
    try {
      await w.write(enc.encode(`retry: 3000\n: ParimiPractice visit assistant (fictional)\n\n`));
      await send('start', { visitId: v?.id ?? null, question: q, chunks: chunks.length, at: new Date().toISOString() });
      for (let i = 0; i < chunks.length; i++) {
        await sleep(gap * (0.6 + Math.random() * 0.8));
        if (opts.fail && i === Math.floor(chunks.length / 2)) { await send('failed', { error: 'stream_interrupted', message: 'The assistant lost its connection (chaos).' }); break; }
        await send('token', { index: i, text: chunks[i] }, i);
      }
      if (!opts.fail) await send('done', { chunks: chunks.length, characters: text.length, text });
    } catch { /* client went away */ }
    try { await w.close(); } catch { /* closed */ }
  })();
  return new Response(readable, { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no', 'x-content-type-options': 'nosniff' } });
}

// ---------- WebSocket: live waiting room ----------
const WALKINS = [['Avery', 'Lindqvist'], ['Jordan', 'Okonkwo'], ['Riley', 'Marchetti'], ['Casey', 'Nakamura'], ['Morgan', 'Delacroix'], ['Quinn', 'Abernathy'], ['Rowan', 'Castellanos'], ['Sage', 'Whitfield']];
export function queueSocket(env: Env, providerId: string, date: string, demo: boolean): Response {
  const pair = new (globalThis as any).WebSocketPair(); const client = pair[0], server = pair[1];
  server.accept();
  let open = true; let seq = 0; let last: Record<string, string> = {};
  const send = (m: Record<string, unknown>) => { if (open) try { server.send(JSON.stringify({ ...m, seq: ++seq, at: new Date().toISOString() })); } catch { open = false; } };
  const read = async () => {
    const rows = await all<any>(env, "SELECT a.id, a.status, a.start, a.patient_id, pt.first_name || ' ' || pt.last_name AS patient_name, pt.mrn FROM appointments a JOIN patients pt ON pt.id = a.patient_id WHERE a.provider_id = ? AND a.start LIKE ? AND a.status != 'cancelled'", providerId, date + '%');
    return rows;
  };
  const started = Date.now();
  (async () => {
    try {
      const rows = await read(); rows.forEach((r) => (last[r.id] = r.status));
      send({ type: 'snapshot', providerId, date, waiting: rows.filter((r) => r.status === 'checked-in').length, statuses: last });
      let tick = 0;
      while (open && Date.now() - started < 10 * 60 * 1000) {
        await sleep(3000); tick++;
        if (!open) break;
        const now = await read();
        for (const r of now) {
          const prev = last[r.id];
          if (prev !== r.status) {
            if (r.status === 'checked-in') send({ type: 'patient_checked_in', appointmentId: r.id, patientId: r.patient_id, patientName: r.patient_name, mrn: r.mrn, start: r.start });
            else send({ type: 'status_changed', appointmentId: r.id, patientName: r.patient_name, from: prev ?? null, status: r.status });
            last[r.id] = r.status;
          }
        }
        if (demo && tick % 3 === 0) {
          const [f, l] = WALKINS[Math.floor(Math.random() * WALKINS.length)]; const n = Math.floor(Math.random() * 9000) + 1000;
          send({ type: 'patient_checked_in', appointmentId: `WALKIN-${n}`, patientId: null, patientName: `${f} ${l}`, mrn: `PP-${String(n).padStart(6, '0')}`, start: new Date().toISOString().slice(0, 16), walkIn: true });
        }
        if (tick % 5 === 0) send({ type: 'ping' });
      }
      if (open) { send({ type: 'bye', reason: 'session limit (10 min); reconnect' }); server.close(1012, 'session limit'); }
    } catch (e: any) { try { server.close(1011, 'server error'); } catch { /* */ } }
  })();
  server.addEventListener('message', (ev: any) => { let m: any = {}; try { m = JSON.parse(ev.data); } catch { /* */ } if (m.type === 'ping') send({ type: 'pong' }); });
  server.addEventListener('close', () => { open = false; });
  server.addEventListener('error', () => { open = false; });
  return new Response(null, { status: 101, webSocket: client } as any);
}

// ---------- 10,000-patient admin directory (deterministic, generated on request) ----------
const FN = ['Olivia', 'Liam', 'Emma', 'Noah', 'Ava', 'Elijah', 'Sophia', 'Mateo', 'Isabella', 'Lucas', 'Mia', 'Levi', 'Amara', 'Ethan', 'Priya', 'Hiro', 'Zara', 'Diego', 'Nora', 'Kai', 'Leila', 'Omar', 'Grace', 'Arjun', 'Chloe', 'Malik', 'Ines', 'Theo', 'Yara', 'Felix'];
const LN = ['Hartley', 'Okafor', 'Nguyen', 'Patel', 'Garcia', 'Kowalski', 'Haddad', 'Moreau', 'Silva', 'Brennan', 'Tanaka', 'Mensah', 'Ivanova', 'Reyes', 'Lindgren', 'Abara', 'Castillo', 'Fischer', 'Kim', 'Duarte', 'Osei', 'Romano', 'Sato', 'Varga', 'Quill', 'Ramos', 'Novak', 'Ellison', 'Bauer', 'Achebe'];
const CITIES: [string, string][] = [['Phoenix', 'AZ'], ['San Jose', 'CA'], ['Denver', 'CO'], ['Tampa', 'FL'], ['Atlanta', 'GA'], ['Chicago', 'IL'], ['Boston', 'MA'], ['Raleigh', 'NC'], ['Albany', 'NY'], ['Columbus', 'OH'], ['Austin', 'TX'], ['Seattle', 'WA']];
const INS = ['Pioneer Health Plan', 'Summit Mutual', 'BlueRiver Care', 'Harbor Health', 'Self-pay'];
export const DIRECTORY_TOTAL = 10000;
export function directoryRow(i: number) {
  const h = strHash('dir' + i); const h2 = strHash('dob' + i);
  const [city, state] = CITIES[h % CITIES.length];
  const y = 1940 + (h2 % 66), m = 1 + ((h2 >>> 3) % 12), d = 1 + ((h2 >>> 7) % 28);
  return { mrn: `PP-${String(i).padStart(6, '0')}`, first_name: FN[h % FN.length], last_name: LN[(h >>> 5) % LN.length], dob: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, city, state, insurer: INS[(h >>> 9) % INS.length], status: (h >>> 11) % 11 === 0 ? 'Inactive' : 'Active' };
}
export function directory(url: URL) {
  const q = (url.searchParams.get('q') ?? '').trim().toLowerCase(); const st = url.searchParams.get('state') ?? '';
  const sort = url.searchParams.get('sort') ?? 'mrn'; const dir = url.searchParams.get('dir') === 'desc' ? -1 : 1;
  const offset = Math.max(0, +(url.searchParams.get('offset') ?? 0) || 0); const limit = Math.min(10000, Math.max(0, +(url.searchParams.get('limit') ?? 100) || 0));
  let rows = Array.from({ length: DIRECTORY_TOTAL }, (_, k) => directoryRow(k + 1));
  if (q) rows = rows.filter((r) => `${r.mrn} ${r.first_name} ${r.last_name} ${r.city}`.toLowerCase().includes(q));
  if (st) rows = rows.filter((r) => r.state === st);
  if (sort !== 'mrn' || dir < 0) { const k = (['mrn', 'last_name', 'first_name', 'dob', 'city', 'state', 'insurer', 'status'].includes(sort) ? sort : 'mrn') as keyof ReturnType<typeof directoryRow>; rows.sort((a, b) => String(a[k]).localeCompare(String(b[k])) * dir || a.mrn.localeCompare(b.mrn)); }
  return { total: DIRECTORY_TOTAL, matched: rows.length, offset, limit, items: rows.slice(offset, offset + limit) };
}

// ---------- audit history (older entries for infinite scroll) ----------
const HIST: [string, string, string][] = [['Dr. Daniel Okafor', 'doctor', 'chart.view'], ['Grace Liu, RN', 'nurse', 'vitals.update'], ['Front Desk · Riverbend', 'frontdesk', 'appointment.checked-in'], ['Ops Admin', 'admin', 'flag.update'], ['Dr. Lena Park', 'doctor', 'rx.send'], ['Billing service', 'admin', 'claim.submit'], ['Patient portal', 'patient', 'login.success'], ['Scheduler', 'admin', 'appointment.booked']];
export const HISTORY_TOTAL = 5000;
export function auditHistory(url: URL) {
  const before = Math.min(HISTORY_TOTAL + 1, Math.max(1, +(url.searchParams.get('before') ?? HISTORY_TOTAL + 1) || HISTORY_TOTAL + 1));
  const limit = Math.min(200, Math.max(1, +(url.searchParams.get('limit') ?? 50) || 50));
  const base = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  const items: { id: string; n: number; at: string; actor: string; role: string; action: string; target: string; detail: string }[] = [];
  for (let n = before - 1; n >= 1 && items.length < limit; n--) {
    const h = strHash('audit' + n); const [actor, role, action] = HIST[h % HIST.length];
    items.push({ id: `H-${String(n).padStart(5, '0')}`, n, at: new Date(base - (HISTORY_TOTAL - n + 1) * 517000).toISOString(), actor, role, action, target: `PT${String(1 + (h >>> 4) % 1200).padStart(5, '0')}`, detail: 'archived' });
  }
  return { total: HISTORY_TOTAL, items, nextBefore: items.length ? items[items.length - 1].n : null };
}

// ---------- slow insurance eligibility ----------
export async function eligibility(url: URL, patient: any) {
  const pinned = url.searchParams.get('ms'); const ms = pinned !== null ? Math.min(10000, Math.max(0, +pinned || 0)) : 2000 + Math.random() * 3000;
  await sleep(ms);
  return json(200, { eligible: true, plan: 'Pioneer Health Plan (fictional)', memberId: 'M48213377', status: 'Active coverage', copay: '$25 primary care · $45 specialist', deductibleRemaining: '$350 of $1,500', checkedAt: new Date().toISOString(), tookMs: Math.round(ms), patientId: patient?.id ?? null });
}
