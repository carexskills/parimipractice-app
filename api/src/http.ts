// HTTP helpers: JSON responses, errors, chaos + latency middleware.
export interface Env { DB: D1Database; ASSETS: Fetcher; JWT_SECRET?: string; PARIMIPRACTICE_TOTP_SECRET?: string; /* Section 11/14: rotate the TOTP seed on a self-hosted copy */ }

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}) { super(message); }
}

export function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
  });
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Paths never touched by chaos (so sign-in stays possible while chaos is on). */
const CHAOS_FREE = [/^\/api\/health$/, /^\/api\/auth\//, /^\/api\/dev\//];

export interface ChaosSettings { chaos: boolean; latency: boolean; errorRate: number; rateLimitRate: number; }

export function readChaos(req: Request, url: URL): ChaosSettings {
  const h = (n: string) => req.headers.get(n);
  const pct = (v: string | null, d: number) => Math.min(90, Math.max(0, Number.isFinite(parseFloat(v ?? '')) ? parseFloat(v as string) : d)) / 100;
  return {
    chaos: (url.searchParams.get('chaos') ?? h('x-parimipractice-chaos') ?? 'off') === 'on',
    latency: (url.searchParams.get('latency') ?? h('x-parimipractice-latency') ?? 'on') !== 'off',
    errorRate: pct(h('x-parimipractice-error-rate'), 15),
    rateLimitRate: pct(h('x-parimipractice-429-rate'), 10),
  };
}

/** Applies random latency (0.5–4 s on data endpoints) and, when chaos is on, random 500 / 429 responses. */
export async function chaosGate(path: string, s: ChaosSettings, minLatencyMs = 0): Promise<Response | null> {
  const free = CHAOS_FREE.some((r) => r.test(path));
  if (s.latency) await sleep(Math.max(minLatencyMs, free ? 200 + Math.random() * 600 : 500 + Math.random() * 3500));
  else if (minLatencyMs) await sleep(minLatencyMs / 3);
  if (!s.chaos || free) return null;
  const roll = Math.random();
  if (roll < s.rateLimitRate) return json(429, { error: 'rate_limited', message: 'Too many requests. Retry after 2 seconds.', retryAfter: 2 }, { 'retry-after': '2' });
  if (roll < s.rateLimitRate + s.errorRate) return json(500, { error: 'internal_error', message: 'Upstream service failed (chaos mode).', traceId: crypto.randomUUID().slice(0, 8) });
  return null;
}

export async function body<T = any>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { throw new HttpError(400, 'bad_json', 'Request body must be JSON.'); }
}

export function need(cond: unknown, status: number, code: string, message: string): asserts cond {
  if (!cond) throw new HttpError(status, code, message);
}
