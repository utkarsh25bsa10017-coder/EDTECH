// Prints an HTML file to an A4 PDF with the local Playwright Chromium.
//   node pipeline/print_pdf.mjs <in.html> <out.pdf> [footer text]
// CHROME overrides the browser path.
import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'web/package.json'));
const { chromium } = require('playwright-core');

function chrome() {
  if (process.env.CHROME !== undefined) return process.env.CHROME || undefined; // CHROME= means playwright's default
  const base = path.join(homedir(), '.cache/ms-playwright');
  for (const d of existsSync(base) ? readdirSync(base).sort().reverse() : []) {
    const p = path.join(base, d, 'chrome-linux/chrome');
    if (d.startsWith('chromium-') && existsSync(p)) return p;
  }
  return undefined; // playwright's own default
}

const [inp, out, footer = ''] = process.argv.slice(2);
if (!inp || !out) {
  console.error('usage: node print_pdf.mjs <in.html> <out.pdf> [footer]');
  process.exit(2);
}
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const browser = await chromium.launch({ executablePath: chrome() });
const page = await browser.newPage();
await page.goto('file://' + path.resolve(inp), { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
await page.pdf({
  path: out,
  format: 'A4',
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate: `<div style="font-size:8px;width:100%;text-align:center;color:#555">${esc(footer)} · <span class="pageNumber"></span> / <span class="totalPages"></span></div>`,
  margin: { top: '13mm', bottom: '15mm', left: '12mm', right: '12mm' },
});
await browser.close();
