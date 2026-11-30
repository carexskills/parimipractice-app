// Section 8 (API layer) / Section 14 (contract tests): a machine-readable OpenAPI 3.1 description of the REST API,
// generated from the live route table so it can never list a route that does not exist. GET /api/openapi.json (public).
type R = { method: string; pattern: string };
const S = (props: Record<string, any>, required: string[] = []) => ({ type: 'object', properties: props, required });
const str = { type: 'string' }, int = { type: 'integer' }, bool = { type: 'boolean' }, num = { type: 'number' };
const items = (ref: string) => S({ items: { type: 'array', items: { $ref: `#/components/schemas/${ref}` } } }, ['items']);
export const schemas: Record<string, any> = {
  Error: S({ error: str, message: str }, ['error', 'message']),
  Health: S({ ok: bool, service: str, version: str, db: str, patients: int, time: str }, ['ok', 'service', 'version']),
  LoginRequest: S({ email: str, password: str }, ['email', 'password']),
  LoginChallenge: S({ mfaRequired: bool, challengeId: str, issuedAt: str, channel: { type: 'string', enum: ['email', 'totp'] }, destination: str, expiresIn: int }, ['mfaRequired', 'challengeId', 'channel']),
  VerifyRequest: S({ challengeId: str, code: { type: 'string', pattern: '^[0-9]{6}$' } }, ['challengeId', 'code']),
  User: S({ id: str, name: str, email: str, role: { type: 'string', enum: ['patient', 'doctor', 'nurse', 'frontdesk', 'admin', 'auditor'] }, patientId: { type: ['string', 'null'] }, providerId: { type: ['string', 'null'] }, clinicId: { type: ['string', 'null'] } }, ['id', 'name', 'email', 'role']),
  Session: S({ token: str, tokenType: { const: 'Bearer' }, expiresIn: int, user: { $ref: '#/components/schemas/User' } }, ['token', 'user']),
  Clinic: S({ id: str, name: str, type: str, city: str, state: str, address: str, phone: str, hours: str, active: int }, ['id', 'name', 'type', 'city', 'state']),
  ClinicList: items('Clinic'),
  Copay: S({ plan: { const: 'Silver' }, visitType: { const: 'Standard visit' }, copayCents: int, copay: str }, ['plan', 'visitType', 'copayCents', 'copay']),
  Faults: S({ faults: { type: 'array', items: { type: 'string', enum: ['copay', 'mfa-resend'] } } }, ['faults']),
  FaultRequest: S({ fault: { type: 'string', enum: ['copay', 'mfa-resend'] }, on: bool }, ['fault', 'on']),
  Appointment: S({ id: { type: 'string', pattern: '^AP-' }, copay_cents: { type: ['integer', 'null'] }, patient_id: str, provider_id: str, start: str, type: str, status: str, reason: str }, ['id', 'start', 'status']),
  AppointmentList: items('Appointment'),
  LabOrder: S({ id: { type: 'string', pattern: '^LO-' }, patient_id: str, provider_id: str, panel: str, priority: str, status: str, created_at: str }, ['id', 'panel', 'status']),
  LabOrderList: items('LabOrder'),
  AuditEntry: S({ id: int, at: str, actor: str, role: str, action: str, target: str, detail: str }, ['id', 'at', 'actor', 'action']),
  AuditList: items('AuditEntry'),
};
const RESP: Record<string, string> = {
  'GET /api/copay': 'Copay', 'GET /api/me/faults': 'Faults', 'PUT /api/me/faults': 'Faults', 'POST /api/appointments': 'Appointment',
  'GET /api/health': 'Health', 'POST /api/auth/login': 'LoginChallenge', 'POST /api/auth/verify': 'Session', 'GET /api/clinics': 'ClinicList', 'POST /api/clinics': 'Clinic',
  'GET /api/appointments': 'AppointmentList', 'GET /api/lab-orders': 'LabOrderList', 'POST /api/lab-orders': 'LabOrder', 'GET /api/audit': 'AuditList',
};
const REQ: Record<string, string> = { 'PUT /api/me/faults': 'FaultRequest', 'POST /api/auth/login': 'LoginRequest', 'POST /api/auth/verify': 'VerifyRequest' };
const PUBLIC = new Set(['GET /api/health', 'POST /api/auth/login', 'POST /api/auth/resend', 'POST /api/auth/verify', 'POST /api/auth/signup', 'POST /api/auth/logout', 'GET /api/dev/mailbox', 'GET /api/openapi.json']);
export function openapi(routes: R[], origin: string) {
  const paths: Record<string, any> = {};
  for (const r of routes) {
    const key = `${r.method} ${r.pattern}`; const p = r.pattern.replace(/:(\w+)/g, '{$1}'); const params = [...r.pattern.matchAll(/:(\w+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: str }));
    if (key === 'GET /api/copay') params.push(
      { name: 'providerId', in: 'query', required: true, schema: str },
      { name: 'type', in: 'query', required: true, schema: { type: 'string', enum: ['In person', 'Virtual'] } as typeof str },
    );
    const tag = r.pattern.split('/')[2]; const ok = RESP[key] ? { $ref: `#/components/schemas/${RESP[key]}` } : { type: 'object' };
    (paths[p] ??= {})[r.method.toLowerCase()] = {
      operationId: (r.method.toLowerCase() + r.pattern.replace(/^\/api/, '').replace(/[/:-](\w)/g, (_m, c: string) => c.toUpperCase())).replace(/[^A-Za-z0-9]/g, ''), tags: [tag], parameters: params.length ? params : undefined,
      security: PUBLIC.has(key) ? [] : undefined,
      requestBody: REQ[key] ? { required: true, content: { 'application/json': { schema: { $ref: `#/components/schemas/${REQ[key]}` } } } } : undefined,
      responses: { [r.method === 'POST' && /clinics$|lab-orders$|appointments$|messages$|documents$/.test(r.pattern) ? '201' : '200']: { description: 'OK', content: { 'application/json': { schema: ok } } }, default: { description: 'Error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } } },
    };
  }
  return {
    openapi: '3.1.0', info: { title: 'ParimiPractice API (fictional training app)', version: '1.0.0', description: 'Fictional data only. Chaos/latency headers: x-parimipractice-chaos, x-parimipractice-latency, x-parimipractice-error-rate, x-parimipractice-429-rate.' },
    servers: [{ url: origin }], security: [{ bearer: [] }, { cookie: [] }],
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, cookie: { type: 'apiKey', in: 'cookie', name: 'pp_session' } }, schemas },
    paths,
  };
}
