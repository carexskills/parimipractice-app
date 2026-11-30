// Auth: PBKDF2 password hashes, HS256 JWTs (WebCrypto), role checks.
import { HttpError } from './http';

export type Role = 'patient' | 'doctor' | 'nurse' | 'frontdesk' | 'admin' | 'auditor'; // auditor: Section 7 read-only compliance role
export interface Claims { sub: string; role: Role; name: string; email: string; pid?: string | null; prov?: string | null; clinic?: string | null; exp: number; iat: number; }

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

async function hmacKey(secret: string) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signJwt(claims: Omit<Claims, 'iat' | 'exp'>, secret: string, ttlSeconds = 8 * 3600): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = b64url(enc.encode(JSON.stringify({ ...claims, iat: now, exp: now + ttlSeconds })));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(`${head}.${payload}`));
  return `${head}.${payload}.${b64url(sig)}`;
}

export async function verifyJwt(token: string, secret: string): Promise<Claims> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new HttpError(401, 'invalid_token', 'Malformed token.');
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromB64url(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw new HttpError(401, 'invalid_token', 'Token signature is invalid.');
  const claims = JSON.parse(new TextDecoder().decode(fromB64url(parts[1]))) as Claims;
  if (claims.exp * 1000 < Date.now()) throw new HttpError(401, 'token_expired', 'Session expired. Sign in again.');
  return claims;
}

export async function hashPassword(password: string, salt?: string): Promise<string> {
  const s = salt ?? b64url(crypto.getRandomValues(new Uint8Array(12)));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(s), iterations: 20000 }, key, 256);
  return `pbkdf2$20000$${s}$${b64url(bits)}`;
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [, , salt] = stored.split('$');
  return (await hashPassword(password, salt)) === stored;
}

export function requireRole(c: Claims | null, ...roles: Role[]): Claims {
  if (!c) throw new HttpError(401, 'unauthenticated', 'Sign in required.');
  if (roles.length && !roles.includes(c.role)) throw new HttpError(403, 'forbidden', `Your role (${c.role}) cannot do this.`);
  return c;
}

export const otpCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
