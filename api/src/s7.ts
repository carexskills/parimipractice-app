// Section 7 (auth, roles and state): TOTP for one opt-in provider account, an auditor account, cookie sessions.
// Nothing here changes the existing demo accounts or API shapes; every addition is a new account, header or endpoint.
import { Env } from './http';
import { run, nowIso } from './db';
import { hashPassword } from './auth';

/** Training-only TOTP secret (RFC 6238, SHA-1, 6 digits, 30 s). Published in the README so tests can generate codes with otplib. */
export const TOTP_SECRET = 'PARIMIPRACTICETOTPDEMO22';
export const TOTP_USERS: Record<string, string> = { 'U-DOCTOR-TOTP': TOTP_SECRET };

function base32(s: string): Uint8Array {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, val = 0; const out: number[] = [];
  for (const ch of s.replace(/=+$/, '').toUpperCase()) { const i = A.indexOf(ch); if (i < 0) continue; val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return new Uint8Array(out);
}
export async function totpAt(secret: string, unixMs: number): Promise<string> {
  const counter = Math.floor(unixMs / 1000 / 30); const msg = new Uint8Array(8); let c = counter;
  for (let i = 7; i >= 0; i--) { msg[i] = c & 255; c = Math.floor(c / 256); }
  const key = await crypto.subtle.importKey('raw', base32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg)); const o = h[19] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1000000).padStart(6, '0');
}
/** Accepts the current 30-second step and one step either side (clock drift), like most authenticator servers. */
export async function totpOk(secret: string, code: string): Promise<boolean> {
  const now = Date.now();
  for (const d of [0, -30000, 30000]) if ((await totpAt(secret, now + d)) === code) return true;
  return false;
}

let extraReady: Promise<void> | null = null;
/** Adds the Section 7 demo accounts once (INSERT OR IGNORE, so existing rows are never touched). */
export function ensureS7Accounts(env: Env) {
  if (!extraReady) extraReady = (async () => {
    const rows: [string, string, string, string, string, string | null, string | null][] = [
      ['U-AUDITOR', 'auditor@parimipractice.test', 'Auditor@123', 'Avery Brooks', 'auditor', null, null],
      ['U-DOCTOR-TOTP', 'doctor.totp@parimipractice.test', 'Doctor@123', 'Dr. Sofia Reyes', 'doctor', 'PR001', 'CL001'],
    ];
    for (const [id, email, pw, name, role, prov, clinic] of rows) {
      await run(env, 'INSERT OR IGNORE INTO users (id, email, password_hash, name, role, patient_id, provider_id, clinic_id, locked, created_at) VALUES (?,?,?,?,?,?,?,?,0,?)', id, email, await hashPassword(pw), name, role, null, prov, clinic, nowIso());
    }
  })().catch((e) => { extraReady = null; throw e; });
  return extraReady;
}

/** Cookie session (opt-in with request header x-parimipractice-session: cookie on /api/auth/verify). */
export const SESSION_COOKIE = 'pp_session';
export function readCookie(req: Request, name: string): string | null {
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}
export function sessionCookie(token: string, maxAge: number) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
export const clearSessionCookie = () => `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
