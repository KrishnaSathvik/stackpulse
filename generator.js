import { escapeHtml, safeColor } from './src/utils/html.js';
import { localDate } from './src/utils/dates.js';
import { AI_TOOLS, TOKEN_PARTS } from './src/cli/card.js';
import { LOGO_DATA_URI } from './src/utils/brand.js';
import { FONT, themeStyle } from './src/reporting/themes.js';

export function generateHTML(input) {
  // Everything below interpolates these escaped copies; raw values are only
  // used for the URL-encoded share text.
  const rawTitle  = String(input.title || 'My AI Coding Stack');
  const rawTools  = input.tools || [];
  const title     = escapeHtml(rawTitle);
  const timeframe = escapeHtml(input.timeframe || '');
  const username  = escapeHtml(String(input.username || '').replace(/^@/, ''));
  const theme     = input.theme;
  const heatmapData = input.heatmapData;
  const tools = rawTools.map(tool => ({
    ...tool,
    key:   String(tool.key ?? ''),
    name:  escapeHtml(tool.name),
    metrics: { ...(tool.metrics || {}) },
  }));
  const metrics = (input.metrics || []).map(m => ({ ...m, label: escapeHtml(m.label) }));

  const t = themeStyle(theme);

  // ── Format helpers (JS, not inside HTML string) ───────────────────────────
  // null/undefined = not available from the source ("\u2014"); 0 is a real zero.
  function fmtVal(val, metric) {
    if (val == null || !Number.isFinite(Number(val))) return '\u2014';
    if (!metric) return String(val);
    if (val === 0) return metric.key === 'cost_usd' ? '$0.00' : '0';
    if (metric.key === 'cost_usd') {
      if (val > 0 && val < 0.005) return '&lt;$0.01';   // never let a real cost read as "$0.00" (HTML-escaped)
      // To the cent, with thousands separators: the same figure the CLI prints.
      return '$' + Number(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    if (metric.key === 'tokens_used') {
      // val is in thousands of tokens: 1e6 K = 1B ("5.36B", not "5363.7M").
      if (val >= 1e6)  return (val / 1e6).toFixed(2) + 'B';
      if (val >= 1000) return (val / 1000).toFixed(1) + 'M';
      return val + 'K';
    }
    // Sessions, commits, lines, etc. — show exact numbers with commas
    if (metric.key === 'sessions' || metric.key === 'commits' || metric.key === 'bugs_fixed' || metric.key === 'files_edited') {
      if (val >= 1000000) return (val / 1000000).toFixed(1) + 'M';
      return Number(val).toLocaleString();
    }
    if (val >= 1000000) return (val / 1000000).toFixed(1) + 'M';
    if (val >= 100000)  return (val / 1000).toFixed(0) + 'k';
    if (val >= 10000)   return (val / 1000).toFixed(1) + 'k';
    return Number(val).toLocaleString();
  }

  const isKnown = v => v != null && Number.isFinite(Number(v));
  // Any included source only partly read makes every total a lower bound.
  const incomplete = tools.filter(tool => !tool.isModelRow && tool.coverage?.status === 'partial');
  const incompleteMark = tool => (tool.coverage?.status === 'partial'
    ? '<sup class="s-flag" title="Incomplete data \u2014 see note below">\u2020</sup>' : '');

  // ── Totals — parent headers + plain rows, NOT model sub-rows ──────────────
  // A total sums only tools that report the metric; coverage records how many did.
  const topLevel = tools.filter(t2 => !t2.isModelRow);
  const totals   = {};
  const coverage = {};
  metrics.forEach(m => {
    const known = topLevel.filter(tool => isKnown(tool.metrics[m.key]));
    coverage[m.key] = { known: known.length, of: topLevel.length };
    totals[m.key]  = known.length ? known.reduce((s, tool) => s + Number(tool.metrics[m.key]), 0) : null;
  });

  const primary  = pickDonutMetric();
  // The chart names every tool while each can have its own shade. With more tools than shades it names the
  // biggest and adds up the rest, which share one grey.
  const inChart = topLevel.filter(tool => (tool.metrics[primary?.key] || 0) > 0).sort((a, b) => b.metrics[primary.key] - a.metrics[primary.key]);
  const folded  = topLevel.length > t.tools.length;
  const named   = folded && inChart.length > t.tools.length ? inChart.slice(0, t.tools.length - 1) : inChart;
  const rest    = inChart.slice(named.length);

  // Each tool takes the next shade of the theme, most used first. A colour set in a config file wins.
  const usage = tool => ['tokens_used', 'sessions'].map(k => Number(tool.metrics[k]) || 0);
  const toolColor = {};
  [...topLevel].sort((a, b) => (folded ? named.includes(b) - named.includes(a) : 0) || usage(b)[0] - usage(a)[0] || usage(b)[1] - usage(a)[1]).forEach((tool, i) => {
    const builtIn = AI_TOOLS.find(x => x.key === tool.key)?.color;
    toolColor[tool.key] = tool.color && tool.color !== builtIn ? safeColor(tool.color)
      : folded && !named.includes(tool) ? t.textMuted : t.tools[i];
  });
  const colorOf = key => toolColor[key] || t.tools[0];
  const dot = key => '<span class="dot" style="background:' + colorOf(key) + '"></span>';

  const costInfos = topLevel.map(tool => tool.costInfo).filter(Boolean);
  const costEstimated = costInfos.some(c => c.kind === 'estimated' || c.kind === 'mixed');
  const isPartialCost = c => !!c && (c.status === 'partial' || (c.status == null && c.partial));
  const costPartial = costInfos.some(isPartialCost);
  const unpricedModels = [...new Set(costInfos.flatMap(c => c.unpricedModels || []))];
  const pricingSources = [...new Set(costInfos.map(c => c.pricingSource).filter(Boolean))];
  // '*' marks a cost that is a lower bound: some usage behind it has no known price
  // '‡' marks a cost that assumes the standard rate where no service tier was recorded
  const tierTools = topLevel.filter(tool => tool.costInfo?.tier && isKnown(tool.costInfo.tier.configuredUsd) && isKnown(tool.metrics.cost_usd));
  // Where each tool's cost comes from, beside the amount: estimated, recorded or mixed.
  const KIND = { estimated: 'est.', recorded: 'rec.', mixed: 'mixed' };
  const costKind = (tool, metric, val) => (metric.key === 'cost_usd' && val != null && KIND[tool.costInfo?.kind]
    ? '<span class="c-kind">' + KIND[tool.costInfo.kind] + '</span>' : '');
  const costMark = (tool, metric, val) =>
    (metric.key === 'cost_usd' && val != null && isPartialCost(tool.costInfo) ? '<sup class="s-flag">*</sup>' : '')
    + (metric.key === 'cost_usd' && val != null && !tool.isModelRow && tierTools.includes(tool) ? '<sup class="s-flag" title="Depends on an unrecorded service tier \u2014 see note below">\u2021</sup>' : '');

  // ── Header summary ─────────────────────────────────────────────────────────
  // The big figures already show sessions, tokens and cost. The line under the title
  // only adds something they do not: an incomplete-data warning, or a
  // tool/metric count when those totals are absent. Share text and social meta
  // still carry the numbers.
  const hdrParts = [];
  if (totals['sessions'])    hdrParts.push(totals['sessions'].toLocaleString() + (totals['sessions'] === 1 ? ' session' : ' sessions'));
  if (totals['tokens_used']) hdrParts.push(fmtVal(totals['tokens_used'], { key: 'tokens_used' }) + ' tokens');
  if (totals['cost_usd'])    hdrParts.push(fmtVal(totals['cost_usd'], { key: 'cost_usd' }));
  const fallbackSummary = topLevel.length + ' tool' + (topLevel.length !== 1 ? 's' : '') + ' \u00b7 ' + metrics.length + ' metric' + (metrics.length !== 1 ? 's' : '');
  const shareParts = hdrParts.length ? hdrParts.slice() : [fallbackSummary];
  if (incomplete.length) shareParts.push('incomplete data');
  const shareSummary = shareParts.join(' \u00b7 ');
  const hdrSub = [timeframe, incomplete.length ? 'incomplete data' : (hdrParts.length ? '' : fallbackSummary)].filter(Boolean).join(' \u00b7 ');

  // ── Table rows ─────────────────────────────────────────────────────────────
  // Tokens and cost get a bar, scaled to the largest row that has one. A tool split
  // into models shows its total; the bars are on the models.
  const barMax = {};
  // With more than three columns only the first of the two has room for one.
  const barKeys = ['tokens_used', 'cost_usd'].filter(k => metrics.some(m => m.key === k)).slice(0, metrics.length > 3 ? 1 : 2);
  for (const k of barKeys) barMax[k] = Math.max(...tools.filter(tool => !tool.isParentHeader).map(tool => Number(tool.metrics[k]) || 0), 0);
  // Room beside each cost for its marks and source, so the amounts stay in one column.
  const costNotes = topLevel.some(tool => isKnown(tool.metrics.cost_usd) && (KIND[tool.costInfo?.kind] || isPartialCost(tool.costInfo) || tierTools.includes(tool)));
  const cell = (tool, metric) => {
    const val = tool.metrics[metric.key] ?? null;
    const isCost = metric.key === 'cost_usd';
    // Models carry only tokens and cost; an empty cell says less than a row of dashes.
    if (tool.isModelRow && val == null && metric.key !== 'tokens_used' && !isCost) return '<td></td>';
    const bar = val > 0 && barMax[metric.key] > 0 && !tool.isParentHeader
      ? '<span class="bar-track"><span class="bar-fill" style="width:' + Math.min(val / barMax[metric.key] * 100, 100).toFixed(1) + '%;background:' + colorOf(tool.key) + '"></span></span>' : '';
    return '<td' + (isCost ? ' class="cost"' : '') + '><div class="bar-wrap">' + bar
      + '<span class="bar-val"' + (isKnown(val) ? '' : ' title="Not available from this tool&#39;s local data"') + '>' + fmtVal(val, metric) + '</span>'
      + (isCost && costNotes ? '<span class="c-side">' + costMark(tool, metric, val) + (tool.isModelRow ? '' : costKind(tool, metric, val)) + '</span>' : '')
      + '</div></td>';
  };
  let toolRows = '';
  for (const tool of tools) {
    const cells = metrics.map(m => cell(tool, m)).join('');
    if (tool.isModelRow) {
      toolRows += '<tr class="model-row"><td><span class="model-label"><span class="model-name">' + tool.name + '</span>'
        // The exact model ID, when the display name is a friendlier label for it
        + (tool.modelId && escapeHtml(tool.modelId) !== tool.name ? '<span class="model-id">' + escapeHtml(tool.modelId) + '</span>' : '')
        + '</span></td>' + cells + '</tr>';
    } else {
      toolRows += '<tr class="tool-row"><td><span class="t-cell">' + dot(tool.key) + '<span class="t-name">' + tool.name + '</span>' + incompleteMark(tool) + '</span></td>' + cells + '</tr>';
    }
  }

  // ── Token composition — counts come from buildCardData (src/cli/card.js) ──
  // The same normalized counts the CLI details view shows; nothing is derived here
  // beyond shares of the total.
  function fmtTokens(n) {
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
    return String(n);
  }
  let tokenHtml = '';
  const comp = input.tokenComposition;
  if (comp && comp.totals && comp.totals.total > 0) {
    const shades = { cacheRead: t.tools[0], cacheWrite: t.tools[1], output: t.tools[4], input: t.tools[3], other: t.borderAccent };
    const parts = TOKEN_PARTS.filter(p => comp.totals[p.key] > 0);
    const pct = (v) => { const x = (v / comp.totals.total) * 100; return (x > 0 && x < 0.1 ? '<0.1' : x.toFixed(1)) + '%'; };
    const swatch = (k) => 'background:' + shades[k];
    const bar = parts.map(p => '<span class="tok-seg" style="width:' + ((comp.totals[p.key] / comp.totals.total) * 100) + '%;' + swatch(p.key) + '"></span>').join('');
    const legend = parts.map(p => '<li><span class="tok-sw" style="' + swatch(p.key) + '"></span><span class="tok-lbl">' + p.label + '</span>'
      + '<span class="tok-val">' + fmtTokens(comp.totals[p.key]) + '</span><span class="tok-pct">' + pct(comp.totals[p.key]).replace('<', '&lt;') + '</span></li>').join('');
    const perTool = comp.tools.length > 1
      ? '<div class="tok-tbl-wrap" tabindex="0" role="region" aria-label="Token composition by tool"><table class="tok-tbl"><thead><tr><th scope="col">Tool</th>'
        + parts.map(p => '<th scope="col">' + p.label + '</th>').join('') + '<th scope="col">Total</th></tr></thead><tbody>'
        + comp.tools.map(tt => '<tr><th scope="row"><span class="t-cell">' + dot(tt.key) + escapeHtml(tt.name) + '</span></th>'
          + parts.map(p => '<td>' + (tt[p.key] > 0 ? fmtTokens(tt[p.key]) : '\u2014') + '</td>').join('')
          + '<td class="tok-tot">' + fmtTokens(tt.total) + '</td></tr>').join('')
        + '</tbody></table></div>'
      : '';
    const notes = [];
    if (comp.totals.cacheRead > 0) notes.push('Cache reads are conversation context the model reads again on each turn. They are priced far below new input, and they are not newly written text. Output is the text the models generated.');
    if (comp.totals.other > 0) notes.push('Other: tokens a tool counts in its total but does not split by type.');
    if (comp.uncovered > 0) notes.push(comp.uncovered + (comp.uncovered === 1 ? ' tool reports' : ' tools report') + ' a token total without a breakdown by type and ' + (comp.uncovered === 1 ? 'is' : 'are') + ' not included here.');
    tokenHtml = ''
      + '<section class="panel tok-section" aria-labelledby="tok-title">'
      + '<div class="panel-head"><h2 class="label" id="tok-title">Token composition</h2><span class="tok-total">' + fmtTokens(comp.totals.total) + ' tokens'
      + (comp.tools.length > 1 ? ' \u00b7 ' + comp.tools.length + ' tools' : ' \u00b7 ' + escapeHtml(comp.tools[0].name)) + '</span></div>'
      + '<div class="tok-bar" role="img" aria-label="' + parts.map(p => p.label + ' ' + pct(comp.totals[p.key]).replace('<', 'under ')).join(', ') + '">' + bar + '</div>'
      + '<ul class="tok-legend">' + legend + '</ul>'
      + perTool
      + notes.map(n => '<p class="tok-note">' + n + '</p>').join('')
      + '</section>';
  }

  // ── Heatmap — per-tool rows ────────────────────────────────────────────────
  let heatmapHtml = '';
  if (heatmapData && heatmapData.length > 0) {
    // Strategy: build toolDailyMap from heatmapData entries.
    // Entries may have toolKey (ideal) or may be missing it (common bug).
    // If toolKey is missing on most entries, fall back to extracting daily
    // arrays directly from each tool's _daily property if available.
    const toolDailyMap = new Map(); // toolKey -> Map<date, sessions>

    // Pass 1: group entries that DO have toolKey
    let withKey = 0;
    for (const entry of heatmapData) {
      if (!entry.date) continue;
      if (entry.toolKey) {
        withKey++;
        if (!toolDailyMap.has(entry.toolKey)) toolDailyMap.set(entry.toolKey, new Map());
        const dm = toolDailyMap.get(entry.toolKey);
        const s = entry.sessions || (entry.tokens > 0 ? 1 : 0) || (entry.totalTokens > 0 ? 1 : 0) || (entry.cost > 0 ? 1 : 0) || (entry.totalCost > 0 ? 1 : 0);
        dm.set(entry.date, (dm.get(entry.date) || 0) + (s || 1));
      }
    }

    // Pass 2: if few/no entries had toolKey, build from entries without it.
    // These are typically flat arrays where each entry has date + totalTokens/sessions
    // but the toolKey was never injected by the main CLI.
    if (withKey < heatmapData.length * 0.5) {
      // Group entries without toolKey by scanning all entries and using
      // any available toolKey, or fall into a merged bucket
      for (const entry of heatmapData) {
        if (!entry.date || entry.toolKey) continue; // skip already-processed
        const key = '_unkeyed';
        if (!toolDailyMap.has(key)) toolDailyMap.set(key, new Map());
        const dm = toolDailyMap.get(key);
        const s = entry.sessions || (entry.tokens > 0 ? 1 : 0) || (entry.totalTokens > 0 ? 1 : 0) || (entry.cost > 0 ? 1 : 0) || (entry.totalCost > 0 ? 1 : 0);
        dm.set(entry.date, (dm.get(entry.date) || 0) + (s || 1));
      }
    }

    // Only show tools that actually have daily data
    const hmTools = [];
    for (const tool of tools) {
      if (tool.isModelRow) continue;
      const dm = toolDailyMap.get(tool.key);
      if (dm && dm.size > 0) hmTools.push({ key: tool.key, name: tool.name, dm });
    }

    // If no per-tool matches found, use _unkeyed merged data as a single row
    if (hmTools.length === 0) {
      const merged = toolDailyMap.get('_unkeyed') || new Map();
      // Also try merging ALL entries as last resort
      if (merged.size === 0) {
        for (const entry of heatmapData) {
          if (!entry.date) continue;
          const s = entry.sessions || (entry.tokens > 0 ? 1 : 0) || (entry.totalTokens > 0 ? 1 : 0) || (entry.cost > 0 ? 1 : 0) || (entry.totalCost > 0 ? 1 : 0);
          merged.set(entry.date, (merged.get(entry.date) || 0) + (s || 1));
        }
      }
      if (merged.size > 0) {
        hmTools.push({ key: '_merged', name: 'All tools', dm: merged });
      }
    }

    if (hmTools.length > 0) {
      // Date range: last 53 weeks
      const today = new Date();
      today.setHours(0,0,0,0);
      const startDate = new Date(today);
      startDate.setDate(today.getDate() - today.getDay() - (52 * 7));

      // Month labels (shared across all rows)
      const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      const monthLabels = [];
      let prevMonth = -1;
      for (let col = 0; col < 53; col++) {
        const d = new Date(startDate);
        d.setDate(startDate.getDate() + col * 7);
        if (d.getMonth() !== prevMonth) {
          monthLabels.push({ col, month: monthNames[d.getMonth()] });
          prevMonth = d.getMonth();
        }
      }

      // One grid per tool. Each grid is an SVG, so it scales with the card and prints sharp.
      const PITCH = 14, CELL = 11, GRID_W = 53 * PITCH - (PITCH - CELL);
      const activeDates = new Set();   // distinct dates: a day used in two tools is one active day
      const plural = (n, one) => n.toLocaleString('en-US') + ' ' + one + (n === 1 ? '' : 's');
      const grids = hmTools.map((ht, i) => {
        const shade = dayShade([...ht.dm.values()]);
        const top = i === 0 ? 20 : 0;   // month names, once, above the first grid
        let cells = i === 0 ? monthLabels.filter((m, j) => !(monthLabels[j + 1]?.col - m.col < 3)).map(({ col, month }) => '<text x="' + col * PITCH + '" y="11" font-size="11" font-weight="500" fill="' + t.textMuted + '">' + month + '</text>').join('') : '';
        let active = 0;
        for (let col = 0; col < 53; col++) {
          for (let row = 0; row < 7; row++) {
            const d = new Date(startDate);
            d.setDate(startDate.getDate() + col * 7 + row);
            if (d > today) continue;
            const dateStr = localDate(d);
            const val = ht.dm.get(dateStr) || 0;
            if (val > 0) { activeDates.add(dateStr); active++; }
            cells += '<rect class="hm-cell" x="' + col * PITCH + '" y="' + (top + row * PITCH) + '" width="' + CELL + '" height="' + CELL + '" rx="2.6" fill="' + (val > 0 ? t.days[shade(val)] : t.border) + '">'
              + '<title>' + dateStr + ': ' + (val > 0 ? plural(val, 'session') : 'no sessions') + '</title></rect>';
          }
        }
        return '<div class="hm-tool"><div class="hm-tool-head"><span class="hm-tool-name">' + ht.name + '</span><span class="hm-tool-days">' + plural(active, 'day') + '</span></div>'
          + '<svg class="hm-grid" font-family="' + SVG_FONT + '" viewBox="0 0 ' + GRID_W + ' ' + (top + 7 * PITCH - (PITCH - CELL)) + '" aria-hidden="true">' + cells + '</svg></div>';
      }).join('');

      const activeText = plural(activeDates.size, 'active day');
      heatmapHtml = ''
        + '<section class="panel heatmap-section" tabindex="0" role="img" aria-label="Daily activity over the last year: ' + activeText + ' across ' + hmTools.map(h => h.name).join(', ') + '">'
        + '<div class="hm-wrap"><div class="panel-head"><h2 class="label">Activity</h2>'
        + '<span class="hm-summary">' + activeText + '</span>'   // per-day session counts are not available for every tool, so no session total here (the big figures have the real one)
        + '</div>' + grids
        + '<div class="hm-legend"><span>Less</span>' + [t.border, ...t.days].map(c => '<span class="hm-key" style="background:' + c + '"></span>').join('') + '<span>More</span></div>'
        + '</div></section>';
    }
  }

  // ── Big figures: one large number, then a tile for each other metric ───────
  const totalMarks = m => (m.key === 'cost_usd' && costPartial && totals[m.key] != null ? '<sup class="s-flag">*</sup>' : '')
    + (m.key === 'cost_usd' && tierTools.length && totals[m.key] != null ? '<sup class="s-flag" title="Depends on an unrecorded service tier \u2014 see note below">\u2021</sup>' : '')
    + (incomplete.length ? '<sup class="s-flag" title="Includes incomplete sources \u2014 see note below">\u2020</sup>' : '');
  const PLAIN_LABEL = { sessions: totals.sessions === 1 ? 'session' : 'sessions', tokens_used: 'tokens used', cost_usd: costEstimated ? 'estimated cost' : 'cost', commits: 'AI commits' };
  const figure = (m, cls, suffix = '') => '<div class="' + cls + '">'
    + '<div class="s-val">' + fmtVal(totals[m.key], m) + totalMarks(m) + '</div>'
    + '<div class="s-lbl">' + (PLAIN_LABEL[m.key] || m.label.toLowerCase()) + suffix
    + (coverage[m.key].known < coverage[m.key].of ? '<span class="s-cov">' + coverage[m.key].known + ' of ' + coverage[m.key].of + ' tools</span>' : '')
    + '</div></div>';
  const lead = metrics.find(m => m.key === 'tokens_used' && totals[m.key] > 0) || metrics.find(m => totals[m.key] > 0) || metrics[0];
  const heroHtml = lead ? figure(lead, 'hero', lead.key === 'cost_usd' ? '' : ' with AI coding tools') : '';
  const tiles = metrics.filter(m => m !== lead).map(m => figure(m, 'tile'));
  // The number of tools fills the row when there is a gap for it.
  if (![4, 6].includes(tiles.length)) tiles.splice(1, 0, '<div class="tile"><div class="s-num">' + topLevel.length + '</div><div class="s-lbl">' + (topLevel.length === 1 ? 'tool used' : 'tools used') + '</div></div>');
  const perRow = tiles.length <= 4 ? tiles.length : tiles.length > 6 ? 4 : 3;
  const tilesHtml = '<div class="tiles' + (perRow === 4 ? ' four' : '') + '" style="--n:' + perRow + '">' + tiles.join('') + '</div>';

  // ── Donut — auto-pick the most visually useful metric ───────────────────
  // Pick the metric where no single tool dominates >85%, preferring tokens > cost > sessions
  function pickDonutMetric() {
    const candidates = metrics.filter(m => {
      const total = topLevel.reduce((s, t2) => s + (t2.metrics[m.key] || 0), 0);
      return total > 0;
    });
    if (candidates.length === 0) return metrics[0];
    // The lower the largest share, the more the ring shows. Tokens win a tie.
    const maxShare = m => Math.max(...topLevel.map(t2 => (t2.metrics[m.key] || 0))) / topLevel.reduce((s, t2) => s + (t2.metrics[m.key] || 0), 0);
    candidates.sort((a, b) => (b.key === 'tokens_used') - (a.key === 'tokens_used'));
    return candidates.reduce((best, m) => (maxShare(m) < maxShare(best) ? m : best));
  }
  const dTotal   = topLevel.reduce((s, t2) => s + (t2.metrics[primary ? primary.key : ''] || 0), 0) || 1;
  let cumAngle   = 0;
  let donutSegs  = '';
  let donutLegend = '';
  const legendRows = named.map(tool => ({ name: tool.name, color: colorOf(tool.key), value: tool.metrics[primary.key] }));
  if (rest.length) legendRows.push({ name: rest.length + ' more tools', color: t.textMuted, value: rest.reduce((n, tool) => n + tool.metrics[primary.key], 0) });

  for (const row of legendRows) {
    const angle = (row.value / dTotal) * 360;
    const cx = 70, cy = 70, ro = 68, ri = 47;
    const a1 = (cumAngle - 90) * Math.PI / 180;
    const a2 = (cumAngle + angle - 90) * Math.PI / 180;
    const lg = angle > 180 ? 1 : 0;
    const d = 'M ' + (cx+ro*Math.cos(a1)) + ' ' + (cy+ro*Math.sin(a1))
      + ' A ' + ro + ' ' + ro + ' 0 ' + lg + ' 1 ' + (cx+ro*Math.cos(a2)) + ' ' + (cy+ro*Math.sin(a2))
      + ' L ' + (cx+ri*Math.cos(a2)) + ' ' + (cy+ri*Math.sin(a2))
      + ' A ' + ri + ' ' + ri + ' 0 ' + lg + ' 0 ' + (cx+ri*Math.cos(a1)) + ' ' + (cy+ri*Math.sin(a1))
      + ' Z';
    donutSegs += '<path d="' + d + '" fill="' + row.color + '" stroke="' + t.surfaceAlt + '" stroke-width="1.5"/>';
    cumAngle += angle;
  }

  // Under half a percent is still some usage: never "0%".
  const share = row => { const x = row.value / dTotal * 100; return x > 0 && x < 0.5 ? '&lt;1%' : Math.round(x) + '%'; };
  for (const row of legendRows) {
    donutLegend += '<div class="leg-item"><span class="dot" style="background:' + row.color + '"></span><span class="leg-name">' + row.name + '</span><span class="leg-pct">' + share(row) + '</span></div>';
  }
  // ── Top models, across tools ───────────────────────────────────────────────
  const modelTotals = new Map();
  for (const m of input.topModels || []) modelTotals.set(m.name, m.tokens);
  const topModels = [...modelTotals].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const modelsHtml = topModels.length > 1
    ? '<section class="panel"><div class="panel-head"><h2 class="label">Top models</h2></div>' + topModels.map(([name, n]) =>
        '<div class="m-row"><div class="m-line"><span class="m-name">' + escapeHtml(name) + '</span><span class="m-val">' + fmtTokens(n) + '</span></div>'
        + '<span class="m-track"><span style="width:' + (n / topModels[0][1] * 100).toFixed(1) + '%"></span></span></div>').join('') + '</section>' : '';

  // One tool has no split to show, so its models get the full width.
  const donutHtml = legendRows.length > 1
    ? '<section class="panel"><div class="panel-head"><h2 class="label">' + primary.label.replace(/ Used$/, '') + ' by tool</h2></div><div class="donut">'
      + '<svg viewBox="0 0 140 140" font-family="' + SVG_FONT + '" role="img" aria-label="' + primary.label + ' by tool: ' + legendRows.map(row => row.name + ' ' + share(row)).join(', ') + '">' + donutSegs
      + '<text x="70" y="77" text-anchor="middle" font-size="19" fill="' + t.text + '" font-weight="700">' + fmtVal(totals[primary.key], primary) + '</text></svg>'
      + '<div class="legend">' + donutLegend + '</div></div></section>' : '';
  const pairHtml = donutHtml || modelsHtml ? '<div class="pair' + (donutHtml && modelsHtml ? '' : ' one') + '">' + donutHtml + modelsHtml + '</div>' : '';

  // ── Share URL ──────────────────────────────────────────────────────────────
  const shareToolLines = rawTools.filter(t2 => !t2.isModelRow).slice(0, 5).map(tool => {
    const parts = [];
    if (tool.metrics.sessions)    parts.push(Number(tool.metrics.sessions).toLocaleString() + ' sessions');
    if (tool.metrics.tokens_used) parts.push(fmtVal(tool.metrics.tokens_used, metrics.find(m => m.key === 'tokens_used')) + ' tokens');
    if (tool.metrics.cost_usd)    parts.push(fmtVal(tool.metrics.cost_usd, metrics.find(m => m.key === 'cost_usd')));
    return (tool.icon || '\u25c6') + ' ' + String(tool.name ?? '') + (parts.length ? ': ' + parts.join(' \u00b7 ') : '');
  }).join('\n');
  const shareLines = [
    rawTitle,
    '',
    shareToolLines,
    '',
    shareSummary,
    '',
    'Generated with stackpulse',
    'https://stackpulsecli.com',
  ].join('\n');
  // Share text is plain text: undo the HTML escaping fmtVal applies (e.g. "&lt;$0.01")
  const shareUrl  = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(shareLines.replace(/&lt;/g, '<'));

  // ── Column headers ─────────────────────────────────────────────────────────
  const footnotes = [];
  // Tools whose source was only partly readable: their numbers are lower bounds.
  if (incomplete.length) {
    footnotes.push('\u2020 Totals are incomplete: ' + incomplete.length + ' source' + (incomplete.length === 1 ? ' was' : 's were')
      + ' only partly readable, so every total is a lower bound.');
  }
  for (const tool of incomplete) {
    const why = (tool.coverage.reasons || [])[0];
    footnotes.push('\u2020 Incomplete: ' + tool.name + (why ? ' \u2014 ' + escapeHtml(why) : '') + '. Its figures are lower bounds.');
  }
  if (costEstimated) footnotes.push('Cost is an API-list-price estimate' + (pricingSources.length ? ' (' + escapeHtml(pricingSources.join('; ')) + ')' : '') + ', not a subscription bill.');
  // Pricing assumptions the collector made (e.g. Codex auto-review priced as gpt-5.6-luna)
  for (const tool of topLevel) {
    if (!isKnown(tool.metrics.cost_usd)) continue;
    for (const a of tool.costInfo?.assumptions || []) footnotes.push(escapeHtml(tool.name) + ': ' + escapeHtml(a));
  }
  for (const tool of tierTools) {
    const tier = tool.costInfo.tier;
    footnotes.push('\u2021 ' + escapeHtml(tool.name) + ': usage that recorded no service tier is costed at the standard rate. At the \u201c'
      + escapeHtml(tier.configured) + '\u201d tier set in the current ' + escapeHtml(tool.name) + ' config, the estimate would be '
      + fmtVal(tier.configuredUsd, { key: 'cost_usd' }) + '. Sessions that recorded a tier are costed at that tier either way.');
  }
  if (costPartial) footnotes.push('* Lower bound: some usage has no known price' + (unpricedModels.length ? ' (' + escapeHtml(unpricedModels.join(', ')) + ')' : '') + '.');
  else if (unpricedModels.length) footnotes.push('No known price for: ' + escapeHtml(unpricedModels.join(', ')) + '; their cost is shown as unavailable.');
  const footnoteHtml = footnotes.length && (incomplete.length || metrics.some(m => m.key === 'cost_usd'))
    ? '  <div class="notes">' + footnotes.map(f => '<div>' + f + '</div>').join('') + '</div>\n' : '';

  const colHeaders = metrics.map(m => '<th scope="col"' + (m.key === 'cost_usd' && costNotes ? ' class="cost-h"' : '') + '>' + m.label + '</th>').join('');

  const css = reportCss(t, metrics.length);

  // ── HTML output (plain string concat — NO nested template literals) ────────
  return '<!DOCTYPE html>\n'
  + '<html lang="en">\n'
  + '<head>\n'
  + '<meta charset="UTF-8"/>\n'
  + '<meta name="viewport" content="width=device-width,initial-scale=1"/>\n'
  + '<title>' + title + '</title>\n'
  + '<meta property="og:title" content="' + title + '"/>\n'
  + '<meta property="og:description" content="' + shareSummary + ' \u00b7 Generated with stackpulse"/>\n'
  + '<meta name="twitter:card" content="summary_large_image"/>\n'
  + '<meta name="twitter:title" content="' + title + '"/>\n'
  + '<meta name="twitter:description" content="' + shareSummary + '"/>\n'
  + '<link rel="icon" type="image/png" href="' + LOGO_DATA_URI + '"/>\n'
  + '<style>\n'
  + css
  + '</style>\n'
  + '</head>\n'
  + '<body>\n'
  + '<div class="card">\n'
  + '  <div class="brand"><span class="brand-name"><img class="logo" src="' + LOGO_DATA_URI + '" width="34" height="34" alt=""/>StackPulse</span>'
  + (username ? '<span class="handle">@' + username + '</span>' : '') + '</div>\n'
  + '  <h1 class="hdr-title">' + title + '</h1>\n'
  + (hdrSub ? '  <div class="hdr-sub">' + hdrSub + '</div>\n' : '')
  + '  ' + heroHtml + '\n'
  + '  ' + tilesHtml + '\n'
  + (pairHtml ? '  ' + pairHtml + '\n' : '')
  + '  <div class="panel tbl-section">\n'
  + '    <div class="tbl-panel" tabindex="0" role="region" aria-label="Usage by tool and model">\n'
  + '      <table>\n'
  + '        <thead><tr><th scope="col">Tool</th>' + colHeaders + '</tr></thead>\n'
  + '        <tbody>' + toolRows + '</tbody>\n'
  + '      </table>\n'
  + '    </div>\n'
  + '  </div>\n'
  + (tokenHtml ? tokenHtml + '\n' : '')
  + (heatmapHtml ? heatmapHtml + '\n' : '')
  + footnoteHtml
  + '  <div class="footer"><span>Make yours: <b>npx stackpulse</b></span><span>stackpulsecli.com</span></div>\n'
  + '</div>\n'
  + '<div class="ft-actions">\n'
  + '  <button class="ft-btn main" onclick="window.print()">Save as PDF</button>\n'
  + '  <a class="ft-btn ft-share" href="' + shareUrl + '" target="_blank" rel="noopener">Share on X</a>\n'
  + '</div>\n'
  + '<script>\n'
  // The PDF is one page, sized to the card, so nothing is cut in two or left half empty.
  + 'var root=document.documentElement,page=document.createElement("style");document.head.appendChild(page);\n'
  + 'addEventListener("beforeprint",function(){root.classList.add("pdf");page.textContent="@page{size:' + CARD_W + 'px "+(Math.ceil(document.querySelector(".card").getBoundingClientRect().height)+1)+"px;margin:0}";});\n'
  + 'addEventListener("afterprint",function(){root.classList.remove("pdf");page.textContent="";});\n'
  + '</script>\n'
  + '</body>\n'
  + '</html>\n';
}

/**
 * Which of the four day shades a value gets: the quarter of the active days it falls in, so one
 * very busy day does not fade the rest. Equal days share a shade, taken from the middle of their run.
 */
export function dayShade(values) {
  const sorted = values.filter(v => v > 0).sort((a, b) => a - b);
  return v => Math.min(3, Math.floor((sorted.indexOf(v) + sorted.lastIndexOf(v) + 1) / (2 * sorted.length) * 4));
}

const CARD_W = 960;
const SVG_FONT = FONT.replace(/'/g, '');   // inside a double-quoted attribute

/** The report's look: the yearly recap's, with room for the details. */
function reportCss(t, columns) {
  const gap = columns > 3 ? 14 : 24;   // between table columns
  const phoneGap = columns > 3 ? 12 : 4;
  const paper = '{display:block;min-height:0;padding:0;background:' + t.surface + '}';
  const paperCard = '{width:' + CARD_W + 'px;border:0;border-radius:0}';
  return ''
    + '*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}\n'
    + 'html{background:' + t.bg + ';-webkit-print-color-adjust:exact;print-color-adjust:exact}\n'
    + 'body{color:' + t.text + ';font:400 15px/1.45 ' + FONT + ';font-variant-numeric:tabular-nums;min-height:100vh;display:flex;flex-direction:column;align-items:center;gap:20px;padding:40px 20px}\n'
    + '.card{container-type:inline-size;width:' + CARD_W + 'px;max-width:100%;border:1px solid ' + t.border + ';border-radius:24px;overflow:hidden;background:radial-gradient(circle at 82% 0,' + t.accent + Math.round(t.glow * 255).toString(16).padStart(2, '0') + ',' + t.accent + '00 70%) 0 0/100% 900px no-repeat ' + t.surface + '}\n'
    + '.card>*{margin-left:48px;margin-right:48px}\n'
    + '.brand{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-top:42px;font-size:20px;font-weight:700}\n'
    + '.brand-name{display:flex;align-items:center;gap:12px}\n'
    + '.logo{width:34px;height:34px;flex:none}\n'
    + '.handle{font-size:17px;font-weight:500;color:' + t.textMuted + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n'
    + '.hdr-title{font-size:40px;font-weight:800;letter-spacing:-1px;line-height:1.15;margin-top:34px;overflow-wrap:anywhere}\n'
    + '.hdr-sub{font-size:18px;color:' + t.textMuted + ';margin-top:6px}\n'
    + '.hero{margin-top:26px}\n'
    + '.hero .s-val{font-size:112px;font-weight:800;letter-spacing:-4px;line-height:1;margin-left:-4px;color:' + t.headline + '}\n'
    + '.hero .s-lbl{font-size:20px;font-weight:500;margin-top:8px}\n'
    + '.s-cov{color:' + t.textMuted + ';font-weight:400}\n'
    + '.s-cov::before{content:" \\00b7  "}\n'
    + '.s-flag{font-size:.5em;font-weight:600;color:' + t.label + ';margin-left:3px;letter-spacing:0;line-height:0}\n'
    + '.tiles{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:14px;margin-top:28px}\n'
    + '.four .s-cov{display:block}.four .s-cov::before{content:none}.four .tile{padding:20px}\n'
    + '.panel,.tile{background:' + t.surfaceAlt + ';border:1px solid ' + t.border + ';border-radius:18px}\n'
    + '.tile{padding:20px 24px}\n'
    + '.hero,.tiles{font-variant-numeric:normal}\n'
    + '.tile .s-val,.tile .s-num{font-size:32px;font-weight:700;letter-spacing:-.5px;line-height:1.2}\n'
    + '.tile .s-lbl{font-size:16px;font-weight:500;color:' + t.textMuted + ';margin-top:4px}\n'
    + '.panel{padding:24px 28px;margin-top:14px;min-width:0}\n'
    + '.panel-head{display:flex;align-items:baseline;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:16px}\n'
    + '.label{font-size:16px;font-weight:700;color:' + t.label + '}\n'
    + '.dot{display:inline-block;width:11px;height:11px;border-radius:50%;flex:none}\n'
    + '.pair{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:14px}\n'
    + '.pair.one{grid-template-columns:1fr}\n'
    + '.pair .panel{margin-top:0}\n'
    + '.donut{display:flex;align-items:center;gap:28px}\n'
    + '.donut svg{width:160px;height:160px;flex:none}\n'
    + '.legend{flex:1;min-width:0;display:grid;gap:12px}\n'
    + '.pair.one .legend{grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px 40px}\n'
    + '.leg-item{display:flex;align-items:center;gap:10px;font-size:16px;min-width:0}\n'
    + '.leg-name{flex:1;min-width:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n'
    + '.leg-pct{color:' + t.textMuted + ';font-weight:500}\n'
    + '.m-row+.m-row{margin-top:13px}\n'
    + '.m-line{display:flex;justify-content:space-between;gap:12px;font-size:16px}\n'
    + '.m-name{font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n'
    + '.m-val{color:' + t.textMuted + ';font-weight:500}\n'
    + '.m-track,.bar-track{display:block;height:6px;border-radius:3px;background:' + t.border + ';overflow:hidden}\n'
    + '.m-track{margin-top:6px}\n'
    + '.m-track span,.bar-fill{display:block;height:100%;min-width:6px;border-radius:3px;background:' + t.accent + '}\n'
    + 'table{width:100%;border-collapse:collapse}\n'
    + 'th{font-size:14px;font-weight:500;color:' + t.textMuted + ';text-align:right;white-space:nowrap}\n'
    + 'th:first-child{text-align:left}\n'
    + '.tbl-panel th:first-child{width:' + (columns > 3 ? 32 : 35) + '%}\n'
    + '.tbl-panel th{padding:0 0 10px ' + gap + 'px}\n'
    + '.tbl-panel td{padding:6px 0 6px ' + gap + 'px;vertical-align:middle}\n'
    + '.tbl-panel th:first-child,.tbl-panel td:first-child{padding-left:0}\n'
    + '.tbl-panel .cost-h{padding-right:44px}\n'
    + '.tool-row td{border-top:1px solid ' + t.border + ';padding-top:16px;font-size:17px;font-weight:700}\n'
    + '.tool-row:not(:last-child) td{padding-bottom:8px}\n'
    + '.tool-row:has(+ .tool-row) td,.model-row:has(+ .tool-row) td{padding-bottom:16px}\n'
    + '.t-cell{display:flex;align-items:center;gap:10px;white-space:nowrap}\n'
    + '.model-label{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 10px;padding-left:21px}\n'
    + '.model-name{font-weight:500}\n'
    + '.model-id{font-size:13px;color:' + t.textMuted + ';overflow-wrap:anywhere}\n'
    + '.bar-wrap{display:flex;align-items:center;justify-content:flex-end;gap:12px}\n'
    + '.bar-track{width:76px;flex:none}\n'
    + '.bar-val{min-width:74px;text-align:right;white-space:nowrap}\n'
    + '.model-row .bar-val{font-weight:500}\n'
    + (columns > 3 ? '.cost .bar-val{margin-left:12px}\n' : '')
    + '.c-side{width:32px;flex:none;white-space:nowrap;margin-left:-4px}\n'
    + '.c-side .s-flag{font-size:12px;margin:0 2px 0 0}\n'
    + '.c-kind{font-size:13px;font-weight:400;color:' + t.textMuted + '}\n'
    + '.tok-total,.hm-summary{font-size:16px;font-weight:600}\n'
    + '.tok-bar{display:flex;gap:2px;height:12px;border-radius:6px;overflow:hidden}\n'
    + '.tok-seg{display:block;min-width:4px}\n'
    + '.tok-legend{list-style:none;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 28px;margin-top:18px}\n'
    + '.tok-legend li{display:flex;align-items:center;gap:9px;min-width:0}\n'
    + '.tok-sw{width:11px;height:11px;border-radius:3px;flex:none}\n'
    + '.tok-lbl{white-space:nowrap}\n'
    + '.tok-val{font-weight:700}\n'
    + '.tok-pct{color:' + t.textMuted + '}\n'
    + '.tok-tbl-wrap{overflow-x:auto;margin-top:18px}\n'
    + '.tok-tbl th,.tok-tbl td{padding:9px 0 9px 20px;text-align:right;white-space:nowrap}\n'
    + '.tok-tbl th:first-child{text-align:left;padding-left:0}\n'
    + '.tok-tbl tbody th{font-size:15px;font-weight:600;color:' + t.text + '}\n'
    + '.tok-tbl tbody tr{border-top:1px solid ' + t.border + '}\n'
    + '.tok-tbl .tok-tot{font-weight:700}\n'
    + '.tok-note{font-size:14px;color:' + t.textMuted + ';line-height:1.5;margin-top:12px}\n'
    + '.heatmap-section{overflow-x:auto}\n'
    + '.hm-tool+.hm-tool{margin-top:18px}\n'
    + '.hm-tool-head{display:flex;align-items:baseline;gap:10px;margin-bottom:8px}\n'
    + '.hm-tool-name{font-size:16px;font-weight:600}\n'
    + '.hm-tool-days{font-size:14px;color:' + t.textMuted + '}\n'
    + '.hm-grid{display:block;width:100%;height:auto}\n'
    + '.hm-cell:hover{stroke:' + t.text + ';stroke-width:1.2}\n'
    + '.hm-legend{display:flex;align-items:center;justify-content:flex-end;gap:5px;margin-top:16px;font-size:14px;color:' + t.textMuted + '}\n'
    + '.hm-legend span:first-child{margin-right:4px}\n'
    + '.hm-legend span:last-child{margin-left:4px}\n'
    + '.hm-key{width:14px;height:14px;border-radius:3.5px}\n'
    + '.notes{margin-top:24px;font-size:14px;color:' + t.textMuted + ';line-height:1.5;display:grid;gap:4px;overflow-wrap:anywhere}\n'
    + '.footer{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 20px;margin-top:28px;padding-bottom:42px;font-size:17px;color:' + t.textMuted + '}\n'
    + '.footer b{font-weight:600;color:' + t.text + '}\n'
    + '.ft-actions{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}\n'
    + '.ft-btn{font:600 15px/1 ' + FONT + ';padding:13px 20px;border-radius:10px;border:1px solid ' + t.borderAccent + ';background:' + t.surfaceAlt + ';color:' + t.text + ';cursor:pointer;text-decoration:none}\n'
    + '.ft-btn.main{background:' + t.button + ';border-color:' + t.button + ';color:' + t.onAccent + '}\n'
    + '.tbl-panel:focus-visible,.tok-tbl-wrap:focus-visible,.heatmap-section:focus-visible{outline:2px solid ' + t.accent + ';outline-offset:4px}\n'
    + '.ft-btn:focus-visible{outline:2px solid ' + t.accent + ';outline-offset:3px}\n'
    + '@media (max-width:720px){body{padding:12px 6px 28px}}\n'
    // By the card's own width, not the window's: the PDF keeps the full layout on a phone too.
    + '@container (max-width:680px){.card>*{margin-left:18px;margin-right:18px}.brand{padding-top:24px}.hdr-title{font-size:29px;margin-top:24px}.hdr-sub{font-size:16px}.hero .s-val{font-size:clamp(56px,21cqw,112px);letter-spacing:-2px;margin-left:-2px}.hero .s-lbl{font-size:17px}'
    + '.tiles{gap:10px;margin-top:22px}.tile{padding:14px 16px}.tile .s-val,.tile .s-num{font-size:24px}.pair,.pair.one .legend{grid-template-columns:minmax(0,1fr)}.panel{padding:18px}.tok-legend{grid-template-columns:1fr}.donut{gap:20px}.donut svg{width:124px;height:124px}'
    + '.tbl-panel{overflow-x:auto}.tbl-panel table{min-width:480px}.bar-track{width:48px}.hm-wrap{min-width:560px}.footer{padding-bottom:24px;font-size:15px}}\n'
    + '@container (max-width:480px){.card>*{margin-left:12px;margin-right:12px}.panel{padding:18px 14px}.tiles{grid-template-columns:1fr 1fr}.tile:last-child:nth-child(odd){grid-column:1/-1}.s-cov{display:block}.s-cov::before{content:none}.donut{gap:16px}.donut svg{width:108px;height:108px}.leg-item,.m-line{font-size:15px}'
    // Three columns fit a phone. More than that scroll sideways, with room between them.
    + '.tbl-panel table{min-width:' + (columns > 3 ? '460px' : 0) + '}.tbl-panel{font-size:13px}.tbl-panel th{padding-left:' + phoneGap + 'px;font-size:12px;white-space:normal;vertical-align:bottom}.tbl-panel td{padding-left:' + phoneGap + 'px}.tool-row td{font-size:14px}.model-row .bar-track,.model-id,.c-kind{display:none}.bar-track{width:28px}.model-label{padding-left:0}.tbl-panel .bar-val{min-width:0;margin-left:0}.bar-wrap{gap:4px}.c-side{width:9px;margin:0}.tbl-panel .cost-h{padding-right:13px}.t-cell{gap:7px;white-space:normal}}\n'
    + 'html.pdf body' + paper + 'html.pdf .card' + paperCard + 'html.pdf .ft-actions{display:none}\n'
    + '@media print{html{background:' + t.surface + '}body' + paper + '.card' + paperCard + '.ft-actions{display:none}.pair,.tiles,.tok-section,.hm-tool,.notes,tr{break-inside:avoid}.panel-head{break-after:avoid}}\n';
}
