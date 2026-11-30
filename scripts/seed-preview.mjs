// Prints a preview of the deterministic seed (same generator the API uses on first boot).
// Usage: node scripts/seed-preview.mjs   (requires `npm run build` first is NOT needed; uses esbuild on the fly)
import { build } from 'esbuild';
const out = await build({ entryPoints: ['api/src/seed.ts'], bundle: true, format: 'esm', write: false, platform: 'node' });
const mod = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const clinics = mod.seedClinics(); const providers = mod.seedProviders(clinics); const patients = mod.seedPatients(providers);
console.log(`${clinics.length} locations, ${providers.length} providers, ${patients.length} patients`);
console.table(clinics.slice(0, 5).map(({ id, name, type, city, state }) => ({ id, name, type, city, state })));
console.table(patients.slice(0, 5).map(({ mrn, first_name, last_name, dob, state, insurer, risk }) => ({ mrn, first_name, last_name, dob, state, insurer, risk })));
