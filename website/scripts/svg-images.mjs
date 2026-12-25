#!/usr/bin/env node
// Images drawn without a browser, from the same fictional demo data as the website:
//   <assets dir>/cli-dark.png     the terminal summary and menu (src/data/terminal-capture.json)
//   <assets dir>/recap-dark.png   the yearly recap, as "Save image" writes it
//
//   RESVG=<path to @resvg/resvg-js> FONTS=<dir with JetBrains Mono .ttf files> \
//     node scripts/svg-images.mjs <recap html written by --recap> <repo assets dir>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const [recapHtml, assetsDir] = process.argv.slice(2);
const { Resvg } = createRequire(import.meta.url)(resolve(process.env.RESVG));
const fontFiles = readdirSync(process.env.FONTS).filter(f => /\.ttf$/.test(f)).map(f => join(process.env.FONTS, f));
const png = (svg, width, defaultFontFamily) => new Resvg(svg, { fitTo: { mode: 'width', value: width },
  font: { loadSystemFonts: true, fontFiles, defaultFontFamily } }).render().asPng();

// ── Terminal ────────────────────────────────────────────────────────────────
const capture = JSON.parse(readFileSync(new URL('../src/data/terminal-capture.json', import.meta.url), 'utf-8'));
const COLOR = { default: '#e2e8f0', white: '#e2e8f0', green: '#4ade80', accent: '#60a5fa', magenta: '#f0abfc', red: '#f87171', yellow: '#fbbf24' };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const SIZE = 13, CW = SIZE * 0.6, LH = 15, X = 22, W = 500, BAR = 35;
// Every character sits on the terminal's grid, so fallback glyphs (✓ ❯ ─) cannot shift a column.
const put = (x, y, s, fill, bold) => s.trim() === '' ? '' :
  `<text y="${y}" x="${[...s].map((_, i) => (x + i * CW).toFixed(2)).join(' ')}" fill="${fill}"${bold ? ' font-weight="700"' : ''} xml:space="preserve">${esc(s)}</text>`;
let y = BAR + 29;
const rows = [put(X, y, '~/Projects', '#60a5fa') + put(X + 11 * CW, y, '$ npx stackpulse', COLOR.default)];
y += 4;
for (const spans of capture.menu) {
  y += LH;
  let col = 0;
  for (const s of spans) {
    const x = X + col * CW, len = [...s.t].length;
    if (/^\s*─+\s*$/.test(s.t)) {   // a rule: one line, not a row of glyphs
      const lead = s.t.length - s.t.trimStart().length;
      rows.push(`<rect x="${x + lead * CW}" y="${y - 5}" width="${s.t.trim().length * CW}" height="1" fill="${COLOR.default}"/>`);
    } else rows.push(put(x, y, s.t, COLOR[s.c] || COLOR.default, s.b));
    col += len;
  }
}
const H = y + 22;
const dots = ['#ff5f57', '#febc2e', '#28c840'].map((c, i) => `<circle cx="${20 + i * 19}" cy="18" r="5.5" fill="${c}"/>`).join('');
writeFileSync(join(assetsDir, 'cli-dark.png'), png(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="'JetBrains Mono','DejaVu Sans Mono'" font-size="${SIZE}">
<clipPath id="r"><rect width="${W}" height="${H}" rx="12"/></clipPath><g clip-path="url(#r)"><rect width="${W}" height="${H}" fill="#0a0a0a"/><rect width="${W}" height="${BAR}" fill="#141414"/><rect y="${BAR}" width="${W}" height="1" fill="#262626"/></g>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="11.5" fill="none" stroke="#262626"/>${dots}<text x="80" y="22" font-size="12" fill="#8a8a8a">zsh — stackpulse</text>${rows.join('')}</svg>`, W * 2, 'JetBrains Mono'));

// ── Recap ───────────────────────────────────────────────────────────────────
const page = readFileSync(recapHtml, 'utf-8');
writeFileSync(join(assetsDir, 'recap-dark.png'), png(page.slice(page.indexOf('<svg'), page.indexOf('</svg>') + 6), 1080, 'Inter'));
console.log('wrote cli-dark.png and recap-dark.png');
