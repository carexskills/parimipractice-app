import { chromium } from 'playwright-core';
const [src, out] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH }); const p = await b.newPage();
await p.goto('file://' + src); await p.pdf({ path: out, format: 'A4', printBackground: true, preferCSSPageSize: true }); await b.close(); console.log('pdf ok');
