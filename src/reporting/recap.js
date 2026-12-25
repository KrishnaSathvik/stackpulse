/**
 * src/reporting/recap.js
 * The yearly recap: one picture (1080 × 1350) that counts a single calendar year.
 *
 *   clipToYear()      keep only a tool's usage from that year
 *   buildRecap()      totals, streaks, top tools and models from the clipped results
 *   recapSvg()        the picture, as SVG with system fonts only
 *   generateRecapHTML() a standalone page around it: save as image, share, hide the cost
 */
import { escapeHtml, safeColor } from '../utils/html.js';
import { LOGO_DATA_URI } from '../utils/brand.js';
import { AI_TOOLS } from '../cli/card.js';
import { themeStyle } from './themes.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n) => String(n).padStart(2, '0');
const known = (v) => v != null && Number.isFinite(Number(v));
const plural = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** In January people look back at the year that just ended. */
export const defaultRecapYear = (now = new Date()) => (now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear());

/** Every date of a year as YYYY-MM-DD. */
function datesOf(year) {
  const out = [];
  for (let d = new Date(Date.UTC(year, 0, 1)); d.getUTCFullYear() === year; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

/**
 * Keep only a tool's usage from `year`. Results that were already read with a date
 * range pass through; the rest are rebuilt from their daily rows. Usage without a
 * date can't be placed in a year, so it is left out. Returns null when nothing is left.
 */
export function clipToYear(rec, year) {
  if (!rec) return null;
  const inYear = (rec.daily || []).filter(d => String(d.date).startsWith(`${year}-`));
  if (rec.provenance?.adapter === 'ccusage' || rec.tool === 'aider') return { ...rec, daily: inYear };
  if (!inYear.length) return null;
  const sum = (k) => inYear.reduce((a, d) => a + (Number(d[k]) || 0), 0);
  const tokens = sum('totalTokens');
  return {
    ...rec,
    sessions: sum('sessions'),
    tokens_used: tokens > 0 ? Math.round(tokens / 100) / 10 : null,
    tokens: null,   // the split by type covers every year
    cost_usd: known(rec.cost_usd) ? sum('totalCost') : null,
    modelBreakdown: [],
    daily: inYear,
  };
}

/**
 * @param {Record<string, object>} results  tool key → scan result, already clipped to `year`
 * @param {{year: number, now?: Date, username?: string, theme?: string, title?: string}} opts
 */
export function buildRecap(results, { year, now = new Date(), username = '', theme = 'dark', title } = {}) {
  const tools = AI_TOOLS.filter(t => results[t.key]).map(t => {
    const r = results[t.key];
    return { key: t.key, name: t.name, color: t.color, sessions: r.sessions || 0, tokens: Math.round((r.tokens_used || 0) * 1000),
      cost: known(r.cost_usd) ? Number(r.cost_usd) : null, costInfo: r.cost || null, incomplete: r.coverage?.status === 'partial' };
  });

  const days = new Map();
  const models = new Map();
  for (const { key } of tools) {
    for (const d of results[key].daily || []) {
      const tokens = Number(d.totalTokens) || 0, sessions = Number(d.sessions) || 0;
      if (!tokens && !sessions) continue;
      const day = days.get(d.date) || { tokens: 0, sessions: 0 };
      day.tokens += tokens; day.sessions += sessions;
      days.set(d.date, day);
    }
    for (const m of results[key].modelBreakdown || []) {
      const tokens = Number(m.tokens) || Math.round((m.tokens_used || 0) * 1000);
      if (tokens > 0) models.set(m.displayName, (models.get(m.displayName) || 0) + tokens);
    }
  }

  const inProgress = now.getFullYear() === year;
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  let streak = 0, run = 0;
  for (const date of datesOf(year)) { run = days.has(date) ? run + 1 : 0; if (run > streak) streak = run; }

  const tokens = tools.reduce((a, t) => a + t.tokens, 0);
  const by = tokens > 0 ? 'tokens' : 'sessions';
  const top = (entries) => entries.reduce((best, e) => (e[1] > (best?.[1] ?? 0) ? e : best), null);
  const months = new Map();
  for (const [date, d] of days) months.set(date.slice(5, 7), (months.get(date.slice(5, 7)) || 0) + d[by]);

  const costs = tools.filter(t => t.cost != null);
  return {
    year, theme, username: String(username || '').replace(/^@/, ''), title: title || `My ${year} in AI coding`,
    inProgress, today,
    sessions: tools.reduce((a, t) => a + t.sessions, 0),
    tokens,
    activeDays: days.size,
    streak,
    cost: costs.length ? costs.reduce((a, t) => a + t.cost, 0) : null,
    costEstimated: costs.some(t => t.costInfo?.kind !== 'recorded'),
    costPartial: costs.length > 0 && tools.some(t => t.tokens > 0 && (t.cost == null || t.costInfo?.status === 'partial')),
    incomplete: tools.some(t => t.incomplete),
    tools: tools.filter(t => t.tokens || t.sessions).sort((a, b) => b.tokens - a.tokens || b.sessions - a.sessions),
    models: [...models].map(([name, n]) => ({ name, tokens: n })).sort((a, b) => b.tokens - a.tokens),
    days,
    busiestDay: top([...days].map(([d, v]) => [d, v[by]]))?.[0] ?? null,
    busiestMonth: top([...months])?.[0] ?? null,
  };
}

export function fmtTokens(n) {
  if (n >= 1e12) return (n / 1e12).toFixed(2) + 'T';
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return String(n);
}
const fmtCost = (r) => (r.cost > 0 && r.cost < 1 ? '$' + r.cost.toFixed(2) : '$' + Math.round(r.cost).toLocaleString('en-US')) + (r.costPartial ? '+' : '');
const dayName = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8))}`;
// Rough text width in ems for a sans-serif face; errs on the wide side, since the viewer's font is unknown.
const em = (s) => [...s].reduce((w, ch) => w + (/[MW@%—]/.test(ch) ? 0.98 : /[A-Z]/.test(ch) ? 0.72 : /[ijl.,:;'|!\s()/-]/.test(ch) ? 0.36 : /[ -~]/.test(ch) ? 0.63 : 1.05), 0);
/** Cut a name so it stays inside `px` at the given size. */
function clip(s, px, size) {
  if (em(s) * size <= px) return s;
  const chars = [...s];
  while (chars.length > 1 && em(chars.join('') + '…') * size > px) chars.pop();
  return chars.join('').trimEnd() + '…';
}
/** The largest size, up to `size`, at which the text fits. */
const fit = (s, px, size) => Math.min(size, Math.floor(px / em(s)));

/** What a post says beside the picture. No cost: that is only in the picture, where it can be hidden. */
export function shareText(r) {
  const facts = [r.tokens > 0 ? `${fmtTokens(r.tokens)} tokens` : null, plural(r.sessions, 'session'), plural(r.activeDays, 'active day'),
    r.streak > 1 ? `a ${r.streak}-day streak` : null].filter(Boolean);
  return `${r.title}: ${facts.join(', ')}.\n\nMake yours: npx stackpulse --recap\nhttps://stackpulsecli.com`;
}

const W = 1080, H = 1350, M = 72;
const FONT = "Inter, 'SF Pro Display', 'Segoe UI', system-ui, -apple-system, Roboto, 'Helvetica Neue', Arial, sans-serif";

/** The picture. Everything from the user's machine is escaped. */
export function recapSvg(r) {
  const c = themeStyle(r.theme);
  const e = escapeHtml;
  const text = (x, y, size, fill, body, { weight = 400, anchor = 'start', extra = '' } = {}) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}"${anchor === 'start' ? '' : ` text-anchor="${anchor}"`}${extra}>${body}</text>`;
  const panel = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="22" fill="${c.surfaceAlt}" stroke="${c.border}" stroke-width="2"/>`;
  const out = [];

  // Head
  out.push(`<image href="${LOGO_DATA_URI}" x="${M}" y="60" width="52" height="52"/>`);
  out.push(text(M + 68, 96, 30, c.text, 'StackPulse', { weight: 700 }));
  if (r.username) out.push(text(W - M, 96, 28, c.textMuted, e(clip('@' + r.username, 480, 28)), { anchor: 'end', weight: 500 }));
  const titleSize = Math.max(38, fit(r.title, W - 2 * M, 60)), title = clip(r.title, W - 2 * M, titleSize);
  out.push(text(M, 206, titleSize, c.text, e(title), { weight: 800, extra: ' letter-spacing="-1.5"' }));
  out.push(text(M, 252, 27, c.textMuted, r.inProgress ? `January 1 to ${dayName(r.today)}, ${r.year}` : `The whole year, January to December`));

  // The big number
  const heroIsTokens = r.tokens > 0;
  out.push(text(M - 6, heroIsTokens ? 420 : 402, heroIsTokens ? 164 : 140, c.accent, heroIsTokens ? fmtTokens(r.tokens) : r.sessions.toLocaleString('en-US'), { weight: 800, extra: ' letter-spacing="-6"' }));
  out.push(text(M, 466, 30, c.text, heroIsTokens ? 'tokens used with AI coding tools' : 'sessions with AI coding tools', { weight: 500 }));

  // Four figures. The last one swaps to "tools used" when the cost is hidden or unknown.
  const tile = (i, value, label, attrs = '') => {
    const w = 222, x = M + i * (w + 16);
    return `<g${attrs}>${panel(x, 502, w, 132)}${text(x + 24, 564, fit(value, w - 44, 44), c.text, e(value), { weight: 700 })}${text(x + 24, 604, 22, c.textMuted, label, { weight: 500 })}</g>`;
  };
  const n = (v) => v.toLocaleString('en-US');
  const tiles = [heroIsTokens ? [n(r.sessions), r.sessions === 1 ? 'session' : 'sessions'] : [n(Math.round(r.sessions / Math.max(1, r.activeDays))), 'sessions a day'],
    [n(r.activeDays), r.activeDays === 1 ? 'active day' : 'active days'], [plural(r.streak, 'day'), 'longest streak']];
  tiles.forEach(([v, l], i) => out.push(tile(i, v, l)));
  const toolsTile = [String(r.tools.length), r.tools.length === 1 ? 'tool used' : 'tools used'];
  if (r.cost != null) {
    out.push(tile(3, fmtCost(r), r.costEstimated ? 'estimated cost' : 'cost', ' id="cost"'));
    out.push(tile(3, ...toolsTile, ' id="no-cost" display="none"'));
  } else out.push(tile(3, ...toolsTile));

  // Top tools and models
  const list = (x, w, heading, rows) => {
    out.push(panel(x, 654, w, 276));
    out.push(text(x + 28, 700, 22, c.accent, heading, { weight: 700 }));
    const max = Math.max(...rows.map(q => q.value), 1);
    rows.forEach((q, i) => {
      const y = 752 + i * 62;
      out.push(text(x + 28, y, 26, c.text, e(clip(q.name, w - 56 - em(q.label) * 24 - 12, 26)), { weight: 600 }));
      out.push(text(x + w - 28, y, 24, c.textMuted, q.label, { anchor: 'end', weight: 500 }));
      out.push(`<rect x="${x + 28}" y="${y + 13}" width="${w - 56}" height="8" rx="4" fill="${c.border}"/>`);
      if (q.value > 0) out.push(`<rect x="${x + 28}" y="${y + 13}" width="${Math.max(8, Math.round((w - 56) * q.value / max))}" height="8" rx="4" fill="${q.color}"/>`);
    });
  };
  const toolRows = r.tools.slice(0, 3).map(t => ({ name: t.name, color: safeColor(t.color, c.accent),
    value: heroIsTokens ? t.tokens : t.sessions, label: t.tokens > 0 ? fmtTokens(t.tokens) : plural(t.sessions, 'session') }));
  const modelRows = r.models.slice(0, 3).map(m => ({ name: m.name, color: c.accent, value: m.tokens, label: fmtTokens(m.tokens) }));
  if (modelRows.length) {
    list(M, 460, toolRows.length > 1 ? 'Top tools' : 'Tool', toolRows);
    list(M + 476, 460, modelRows.length > 1 ? 'Top models' : 'Model', modelRows);
  } else list(M, W - 2 * M, toolRows.length > 1 ? 'Top tools' : 'Tool', toolRows);

  // Every day of the year. Shade: which quarter of the active days this one falls in.
  out.push(panel(M, 950, W - 2 * M, 278));
  const metric = (d) => (heroIsTokens ? d.tokens : d.sessions);
  const sorted = [...r.days.values()].map(metric).filter(v => v > 0).sort((a, b) => a - b);
  const shade = (d) => {
    const v = metric(d);
    if (!(v > 0)) return 0.3;
    return [0.35, 0.55, 0.78, 1][Math.min(3, Math.floor((sorted.indexOf(v) / sorted.length) * 4))];
  };
  const first = new Date(Date.UTC(r.year, 0, 1)).getUTCDay();
  const dates = datesOf(r.year);
  const cols = Math.ceil((first + dates.length) / 7);
  const x0 = M + 28, pitch = (W - 2 * M - 56 + 3) / cols, cell = (pitch - 3.4).toFixed(2), y0 = 1022;
  dates.forEach((date, i) => {
    const col = Math.floor((first + i) / 7), row = (first + i) % 7;
    const x = (x0 + col * pitch).toFixed(2), y = (y0 + row * pitch).toFixed(2);
    if (date.endsWith('-01')) out.push(text(x, 1006, 18, c.textMuted, MONTHS[Number(date.slice(5, 7)) - 1].slice(0, 3)));
    const d = r.days.get(date);
    const future = r.inProgress && date > r.today;
    out.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3.5" fill="${d ? c.accent : c.border}"${d && shade(d) < 1 ? ` opacity="${shade(d)}"` : future ? ' opacity="0.45"' : ''}/>`);
  });
  const facts = [r.busiestDay ? `Busiest day: <tspan fill="${c.text}" font-weight="600">${dayName(r.busiestDay)}</tspan>` : null,
    r.busiestMonth ? `Busiest month: <tspan fill="${c.text}" font-weight="600">${MONTHS[Number(r.busiestMonth) - 1]}</tspan>` : null].filter(Boolean);
  if (facts[0]) out.push(text(M + 28, 1198, 24, c.textMuted, facts[0]));
  if (facts[1]) out.push(text(W - M - 28, 1198, 24, c.textMuted, facts[1], { anchor: 'end' }));

  // Foot
  out.push(text(M, 1286, 25, c.textMuted, `Make yours: <tspan fill="${c.text}" font-weight="600">npx stackpulse --recap</tspan>`));
  out.push(text(W - M, 1286, 25, c.textMuted, 'stackpulsecli.com', { anchor: 'end' }));

  const label = `${r.title}: ${heroIsTokens ? fmtTokens(r.tokens) + ' tokens, ' : ''}${plural(r.sessions, 'session')}, ${plural(r.activeDays, 'active day')}, longest streak ${plural(r.streak, 'day')}.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" id="recap" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${e(FONT)}" role="img" aria-label="${e(label)}">`
    + `<defs><radialGradient id="glow" cx="82%" cy="4%" r="75%"><stop offset="0" stop-color="${c.accent}" stop-opacity="0.16"/><stop offset="1" stop-color="${c.accent}" stop-opacity="0"/></radialGradient></defs>`
    + `<rect width="${W}" height="${H}" fill="${c.surface}"/><rect width="${W}" height="${H}" fill="url(#glow)"/>`
    + out.join('') + '</svg>';
}

/** The page around the picture. Works offline; nothing is loaded or sent. */
export function generateRecapHTML(r) {
  const c = themeStyle(r.theme);
  const notes = [];
  if (r.cost != null && r.costEstimated) notes.push('The cost is an estimate at public API prices, not a bill.');
  if (r.costPartial) notes.push('Some usage has no known price, so the real figure is higher.');
  if (r.incomplete) notes.push('Some usage could not be read, so the totals are minimums.');
  const share = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(shareText(r));
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escapeHtml(r.title)}</title>
<link rel="icon" type="image/png" href="${LOGO_DATA_URI}"/>
<style>
*{box-sizing:border-box;margin:0}
body{background:${c.bg};color:${c.text};font-family:${FONT};min-height:100vh;display:flex;flex-direction:column;align-items:center;gap:18px;padding:24px 16px}
#recap{display:block;height:auto;width:min(100%,calc((100vh - 150px)*.8),1080px);min-width:min(100%,340px);border-radius:18px;border:1px solid ${c.border}}
.bar{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}
.bar a,.bar button{font:600 15px/1 ${FONT};padding:13px 20px;border-radius:10px;border:1px solid ${c.borderAccent};background:${c.surfaceAlt};color:${c.text};cursor:pointer;text-decoration:none}
.bar .main{background:${c.accent};border-color:${c.accent};color:${c.onAccent}}
.bar a:focus-visible,.bar button:focus-visible{outline:3px solid ${c.accent};outline-offset:3px}
p{font-size:14px;line-height:1.5;color:${c.textMuted};text-align:center;max-width:560px}
@media print{.bar,p{display:none}#recap{width:100%;border:0}}
</style>
</head>
<body>
${recapSvg(r)}
<div class="bar">
<button class="main" id="save">Save image</button>
<a href="${escapeHtml(share)}" target="_blank" rel="noopener">Share on X</a>
${r.cost != null ? '<button id="toggle" aria-pressed="false">Hide cost</button>\n' : ''}</div>
<p id="note" role="status">${notes.join(' ')}</p>
<script>
var svg=document.getElementById('recap'),name='stackpulse-${r.year}';
function get(url,ext){var a=document.createElement('a');a.href=url;a.download=name+ext;document.body.appendChild(a);a.click();a.remove();}
document.getElementById('save').onclick=function(){
  var url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg)),img=new Image();
  img.onload=function(){try{var c=document.createElement('canvas');c.width=${W * 2};c.height=${H * 2};c.getContext('2d').drawImage(img,0,0,c.width,c.height);get(c.toDataURL('image/png'),'.png');}catch(e){get(url,'.svg');}};
  img.onerror=function(){get(url,'.svg');};
  img.src=url;
};
var t=document.getElementById('toggle');
if(t)t.onclick=function(){var cost=document.getElementById('cost'),other=document.getElementById('no-cost'),hide=cost.getAttribute('display')!=='none';
  cost.setAttribute('display',hide?'none':'inline');other.setAttribute('display',hide?'inline':'none');
  t.textContent=hide?'Show cost':'Hide cost';t.setAttribute('aria-pressed',String(hide));};
</script>
</body>
</html>
`;
}
