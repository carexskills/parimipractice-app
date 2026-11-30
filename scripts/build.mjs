// Build: API worker + web bundle + static assets → dist/site (deployable folder).
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
const out = 'dist/site';
rmSync(out, { recursive: true, force: true }); mkdirSync(out + '/assets', { recursive: true });
cpSync('web/public', out, { recursive: true });
await build({ entryPoints: ['api/src/index.ts'], bundle: true, format: 'esm', target: 'es2022', outfile: out + '/_worker.js', legalComments: 'none' });
await build({ entryPoints: ['web/src/main.ts'], bundle: true, format: 'esm', target: 'es2020', outfile: out + '/assets/app.js', minify: true, sourcemap: false });
await build({ entryPoints: ['web/src/frames.ts'], bundle: true, format: 'iife', target: 'es2020', outfile: out + '/assets/frames.js', minify: true });
writeFileSync(out + '/tab-site.json', JSON.stringify({ kind: 'worker', entry: '_worker.js', bindings: [{ type: 'd1', name: 'DB' }], worker: { compatibility_date: '2026-08-01', not_found_handling: 'none', html_handling: 'none' } }, null, 2));
console.log('built', out);
