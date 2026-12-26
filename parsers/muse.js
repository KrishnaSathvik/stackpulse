/**
 * parsers/muse.js
 * Muse Code (Meta's coding CLI) usage from its local session logs.
 *
 *   ~/.local/share/muse/sessions/YYYY/MM/DD/<session>/session.jsonl            (every platform)
 *   …/<session>/subagent/<child>/session.jsonl                                  runs it delegated
 *
 * One JSON record per line. Tokens are on `model_completed` events, and on
 * `automated_review_completed` for its own review calls:
 *   { id, recorded_at (µs), payload: { event: { kind, model, usage: {
 *       input_tokens, output_tokens, cached_tokens, cache_read_tokens, cache_write_tokens, reasoning_tokens } } } }
 * `input_tokens` includes cache reads and writes, and `output_tokens` includes reasoning.
 * `goal_usage_attribution` and `workflow_child_lifecycle` repeat tokens already counted, so
 * they are never read. Muse records no cost; it is estimated from Meta's published prices.
 *
 * Written from published samples (ccusage issue 1694) and two open-source readers that were
 * checked against real logs (CodexBar, tokscale).
 */

import { createReadStream, existsSync, readdirSync } from 'fs';
import { createInterface } from 'readline';
import { basename, dirname, join, relative, sep } from 'path';
import { homedir } from 'os';
import { displayModelName } from '../src/models/catalog.js';
import { recordCost, roundUsd, summarizeCost } from '../src/core/cost.js';
import { localDate } from '../src/utils/dates.js';

const COUNTED = new Set(['model_completed', 'automated_review_completed']);

// USD per million tokens, from https://dev.meta.ai/docs/pricing-rate-limits (2026-12-25).
// Meta lists no price for cache writes, so they cost the input rate. The Contributor
// models were withdrawn on 2026-12-16; their last published price applies to older usage.
const PRICES = {
  'muse-wonder-1.0': { input: 4, cached: 0.2, output: 20 },
  'muse-spark-1.3': { input: 1.25, cached: 0.15, output: 4.25 },
  'muse-spark-1.2': { input: 1.25, cached: 0.15, output: 4.25 },
  'muse-spark-1.1': { input: 1.25, cached: 0.15, output: 4.25 },
  'muse-spark-1.3-contributor': { input: 0.1, cached: 0.002, output: 0.2 },
  'muse-spark-1.2-contributor': { input: 0.1, cached: 0.002, output: 0.2 },
  'muse-ember-1.1': { input: 0.07, cached: 0.002, output: 0.35 },
  // Above 200K input tokens the whole request costs more.
  'muse-ember-1.0': { input: 0.1, cached: 0.004, output: 0.5, over200K: { input: 0.3, cached: 0.012, output: 1.5 } },
};

function sessionsRoot(home = homedir()) {
  if (process.env.MUSE_DATA_DIR) return join(process.env.MUSE_DATA_DIR, 'sessions');
  return join(process.env.XDG_DATA_HOME || join(home, '.local', 'share'), 'muse', 'sessions');
}

export function detect(opts = {}) {
  return existsSync(sessionsRoot(opts.home));
}

/** Every session.jsonl under the root. Dot folders hold views built from the same logs. */
function findLogs(dir, out = []) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    if (e.isDirectory()) findLogs(join(dir, e.name), out);
    else if (e.name === 'session.jsonl') out.push(join(dir, e.name));
  }
  return out;
}

/** A delegated run belongs to the session that started it. */
function sessionOf(root, file) {
  const parts = relative(root, dirname(file)).split(sep);
  const sub = parts.indexOf('subagent');
  return sub > 0 ? parts.slice(0, sub).join('/') : parts.join('/');
}

const count = (v) => (Number.isFinite(v) && v > 0 ? v : 0);

/** One usage record → tokens by type, or null when it carries none. */
function readUsage(usage) {
  const input = count(usage?.input_tokens), output = count(usage?.output_tokens);
  if (input + output === 0) return null;
  const cacheRead = Math.min(input, count(usage.cache_read_tokens ?? usage.cached_input_tokens ?? usage.cached_tokens));
  const cacheWrite = Math.min(input - cacheRead, count(usage.cache_write_tokens));
  return { input: input - cacheRead - cacheWrite, output, cacheRead, cacheWrite,
    reasoning: Math.min(output, count(usage.reasoning_tokens)), total: input + output };
}

function priceOf(model, t) {
  const p = PRICES[String(model).split('/').pop()];
  if (!p) return null;
  const r = p.over200K && t.input + t.cacheRead + t.cacheWrite > 200_000 ? p.over200K : p;
  return ((t.input + t.cacheWrite) * r.input + t.cacheRead * r.cached + t.output * r.output) / 1e6;
}

/** Records on a line: itself, or the records a `retained_frame` carries as JSON text. */
function recordsOn(line) {
  const row = JSON.parse(line);
  const children = row?.children ?? row?.payload?.children;
  if (!Array.isArray(children)) return [row];
  return children.flatMap(c => { try { return [JSON.parse(c.record_json)]; } catch { return []; } });
}

export async function parse(opts = {}) {
  const root = sessionsRoot(opts.home);
  const files = findLogs(root).sort();
  const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0, total: 0 };
  const models = new Map(), days = new Map(), lastDay = new Map(), seen = new Set();
  let unreadableFiles = 0, unreadableRecords = 0;

  for (const file of files) {
    const session = sessionOf(root, file);
    let broken = false;   // a cut-off last line is normal while a session is running
    try {
      let n = 0;
      for await (const line of createInterface({ input: createReadStream(file, 'utf-8'), crlfDelay: Infinity })) {
        n++;
        if (broken) { unreadableRecords++; broken = false; }
        if (![...COUNTED].some(k => line.includes(k))) continue;
        let rows;
        try { rows = recordsOn(line); } catch { broken = true; continue; }
        for (const row of rows) {
          const event = row?.payload?.event;
          if (!COUNTED.has(event?.kind)) continue;
          const t = readUsage(event.usage);
          if (!t) continue;
          const at = new Date(Number(row.recorded_at) / 1000);
          if (!(at.getTime() > 0)) { unreadableRecords++; continue; }
          // The record id is unique, so a record copied into another log counts once.
          const id = row.id ?? `${row.stream?.id ?? basename(dirname(file))}:${row.sequence ?? n}`;
          if (seen.has(id)) continue;
          seen.add(id);
          const date = localDate(at);
          if ((opts.since && date < opts.since) || (opts.until && date > opts.until)) continue;

          const model = (typeof event.model === 'string' ? event.model : event.model?.model_id)?.trim() || null;
          const usd = priceOf(model, t);
          for (const k of Object.keys(tokens)) tokens[k] += t[k];
          const m = models.get(model) || { id: model, tokens: 0, usd: 0, missingPricing: false };
          m.tokens += t.total;
          if (usd == null) m.missingPricing = true; else m.usd += usd;
          models.set(model, m);
          const d = days.get(date) || { tokens: 0, cost: 0 };
          d.tokens += t.total; d.cost += usd ?? 0;
          days.set(date, d);
          if (date > (lastDay.get(session) ?? '')) lastDay.set(session, date);
        }
      }
    } catch { unreadableFiles++; }
  }

  const reasons = [];
  if (unreadableFiles) reasons.push(`${unreadableFiles} usage ${unreadableFiles === 1 ? 'file' : 'files'} could not be read and ${unreadableFiles === 1 ? 'was' : 'were'} skipped`);
  if (unreadableRecords) reasons.push(`${unreadableRecords} usage ${unreadableRecords === 1 ? 'record' : 'records'} could not be read and ${unreadableRecords === 1 ? 'was' : 'were'} skipped`);
  if (models.size === 0) {
    if (reasons.length) throw new Error(reasons.join('; '));
    return null;
  }

  // Like the collector's tools, a session counts on the last day it was used.
  const sessionDays = new Map();
  for (const day of lastDay.values()) sessionDays.set(day, (sessionDays.get(day) || 0) + 1);
  const list = [...models.values()].sort((a, b) => b.tokens - a.tokens);
  const cost = summarizeCost(list, { pricingSource: 'Meta list prices' });
  const toK = (n) => Math.round(n / 100) / 10;
  return {
    tool: 'muse',
    sessions: lastDay.size,
    tokens_used: toK(tokens.total),
    cost_usd: cost.usd,
    models: list.map(m => displayModelName(m.id)),
    modelBreakdown: list.map(m => {
      const c = recordCost(m);
      return { model: m.id, displayName: displayModelName(m.id), tokens_used: toK(m.tokens), tokens: m.tokens,
        cost_usd: roundUsd(c.usd), costStatus: c.status, missingPricing: m.missingPricing };
    }),
    daily: [...days.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([date, d]) => ({ date, toolKey: 'muse', totalTokens: d.tokens, totalCost: roundUsd(d.cost), sessions: sessionDays.get(date) || 0 })),
    tokens,
    cost,
    provenance: { adapter: 'muse-code', sourceVersion: null, pricing: 'meta-list' },
    diagnostics: [],
    coverage: { status: reasons.length ? 'partial' : 'complete', reasons },
  };
}
