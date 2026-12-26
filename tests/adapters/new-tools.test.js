// Copilot CLI, Grok Build, Cline (through the pinned collector) and Muse Code (our own reader).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withHome, jsonl } from '../helpers/home.js';
import { NEW_TOOLS_HOME, museTurn } from '../helpers/new-tools-home.js';
import { resetCcusageCache, resolveCcusage } from '../../src/collectors/ccusage.js';
import { clipToYear } from '../../src/reporting/recap.js';
import { buildCardData, topModels } from '../../src/cli/card.js';
import * as copilot from '../../parsers/copilot.js';
import * as grok from '../../parsers/grok.js';
import * as cline from '../../parsers/cline.js';
import * as muse from '../../parsers/muse.js';

process.env.TZ = 'UTC';
const PARSERS = { copilot, grok, cline, muse };
const found = resolveCcusage();
const skip = !found.ok && found.reason;
const Y2026 = { since: '2026-01-01', until: '2026-12-31' };
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} vs ${b}`);

function home(t, files = NEW_TOOLS_HOME) {
  for (const k of ['COPILOT_HOME', 'COPILOT_OTEL_FILE_EXPORTER_PATH', 'GROK_HOME', 'CLINE_DATA_DIR', 'MUSE_DATA_DIR', 'XDG_DATA_HOME', 'XDG_CONFIG_HOME', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME']) delete process.env[k];
  resetCcusageCache();
  t.after(resetCcusageCache);
  return withHome(t, files);
}
const read = async (key, range = {}) => PARSERS[key].parse(range);

test('Copilot CLI: tokens by type, GitHub’s own charge where logged, an estimate elsewhere', { skip }, async (t) => {
  home(t);
  const r = await read('copilot');
  assert.equal(r.sessions, 2);
  assert.deepEqual([r.tokens.input, r.tokens.output, r.tokens.cacheRead, r.tokens.cacheWrite, r.tokens.total],
    [100 + 1000 + 500, 100 + 200 + 50, 3000, 100, 1300 + 3200 + 550]);
  const by = Object.fromEntries(r.modelBreakdown.map(m => [m.displayName, m]));
  near(by['Opus 5.6'].cost_usd, 0.025, 'recorded credits');
  near(by['GPT-6.2 Sol'].cost_usd, (1000 * 2 + 2000 * 0.1 + 200 * 10) / 1e6, 'estimate');
  assert.equal(by['Sonnet 4.5'].tokens, 550);
  assert.equal(r.cost.kind, 'mixed');
  assert.equal(r.cost.status, 'complete');
});

test('Grok Build: the cost Grok recorded, reasoning not counted twice', { skip }, async (t) => {
  home(t);
  const r = await read('grok');
  assert.equal(r.sessions, 2);
  assert.deepEqual([r.tokens.input, r.tokens.output, r.tokens.cacheRead, r.tokens.total], [600 + 700, 300, 400, 2000]);
  near(r.cost_usd, 0.006, 'recorded');
  assert.equal(r.cost.kind, 'recorded');
  assert.deepEqual(r.models, ['Grok 4.7', 'Grok Code Fast 1']);
});

test('Cline: extension and CLI, recorded cost, requests with no model left out', { skip }, async (t) => {
  home(t);
  const r = await read('cline');
  assert.equal(r.sessions, 2);
  assert.equal(r.tokens.total, 2 * 630 + 340);
  near(r.cost_usd, 0.005, 'recorded');
  assert.equal(r.cost.kind, 'recorded');
  // The same model through two providers is one row in the report, and both IDs stay in the details.
  assert.equal(r.modelBreakdown.filter(m => m.displayName === 'Opus 5.6').length, 2);
  const card = buildCardData({ scanned: { cline: r }, selectedKeys: ['cline'], selectedMetrics: ['sessions', 'tokens_used', 'cost_usd'], details: {} });
  const opus = card.tools.filter(x => x.isModelRow && x.name === 'Opus 5.6');
  assert.equal(opus.length, 1);
  near(opus[0].metrics.cost_usd, 0.004, 'both providers');
  assert.equal(topModels({ cline: r }, ['cline'])[0].name, 'Opus 5.6');
});

test('Cline: its own task list stands in when no request names a model', { skip }, async (t) => {
  home(t, { '.config/Code/User/globalStorage/saoudrizwan.claude-dev/state/taskHistory.json': [
    { id: '1', ts: Date.parse('2025-03-01T10:00:00Z'), task: 'x', tokensIn: 1000, tokensOut: 200, cacheReads: 300, cacheWrites: 0, totalCost: 0.01 },
    { id: '1', ts: Date.parse('2025-03-01T10:00:00Z'), task: 'x', tokensIn: 1000, tokensOut: 200, cacheReads: 300, cacheWrites: 0, totalCost: 0.01 },
    { id: '2', ts: Date.parse('2026-03-01T10:00:00Z'), task: 'y', tokensIn: 100, tokensOut: 20, totalCost: 0.02 }] });
  const r = await read('cline');
  assert.equal(r.sessions, 2);
  assert.equal(r.tokens.total, 1620);
  assert.equal(r.cost.kind, 'recorded');
  assert.equal(clipToYear(await read('cline', Y2026), 2026).tokens_used, 0.1);
});

test('Muse Code: one count per request, delegated runs join their session, cost from Meta’s prices', async (t) => {
  home(t);
  const r = await read('muse');
  assert.equal(r.sessions, 2);
  assert.deepEqual([r.tokens.input, r.tokens.cacheRead, r.tokens.output, r.tokens.reasoning, r.tokens.total],
    [2000 + 1000 + 5000 + 2000, 25_000, 400 + 100 + 50 + 100, 100, 27_400 + 1100 + 5050 + 2100]);
  const by = Object.fromEntries(r.modelBreakdown.map(m => [m.displayName, m.cost_usd]));
  near(by['Muse Spark 1.3'], (2000 * 1.25 + 25_000 * 0.15 + 400 * 4.25) / 1e6, 'spark');
  near(by['Muse Wonder 1.0'], (1000 * 4 + 100 * 20) / 1e6, 'wonder');
  near(by['Muse Ember 1.1'], (5000 * 0.07 + 50 * 0.35) / 1e6, 'ember');
  assert.equal(r.cost.kind, 'estimated');
  assert.equal(r.cost.status, 'complete');
  assert.equal(r.coverage.status, 'complete');
  assert.deepEqual(r.daily.map(d => [d.date, d.totalTokens, d.sessions]), [['2025-12-30', 2100, 1], ['2026-12-05', 32_450, 0], ['2026-12-06', 1100, 1]]);
  near(r.daily.reduce((a, d) => a + d.totalCost, 0), r.cost_usd, 'days add up');
});

test('Muse Code: long requests, unknown models, wrapped records and damaged lines', async (t) => {
  const u = (input, output) => ({ input_tokens: input, output_tokens: output });
  const file = '.local/share/muse/sessions/2026/12/07/s/session.jsonl';
  const wrapped = museTurn('s', 5, '2026-12-07T10:00:05Z', 'muse-spark-1.3', u(1000, 0));
  const h = home(t, { [file]: jsonl(
    museTurn('s', 1, '2026-12-07T10:00:00Z', 'muse-ember-1.0', u(200_001, 0)),
    museTurn('s', 2, '2026-12-07T10:00:01Z', 'muse-ember-1.0', u(200_000, 0)),
    museTurn('s', 3, '2026-12-07T10:00:02Z', 'someone-elses-model', u(500, 5)),
    museTurn('s', 4, '2026-12-07T10:00:03Z', { model_id: 'muse-spark-1.3' }, { ...u(100, 10), total_tokens: 110 }, { kind: 'automated_review_completed' }),
    { kind: 'retained_frame', children: [{ record_json: JSON.stringify(wrapped) }] },
    wrapped,
  ) + '{"payload":{"event":{"kind":"model_completed"' });
  const r = await read('muse');
  const by = Object.fromEntries(r.modelBreakdown.map(m => [m.model, m]));
  near(by['muse-ember-1.0'].cost_usd, (200_001 * 0.3 + 200_000 * 0.1) / 1e6, 'whole request at the higher rate');
  assert.equal(by['someone-elses-model'].cost_usd, null);
  assert.equal(by['muse-spark-1.3'].tokens, 1110);
  assert.equal(r.cost.status, 'partial');
  assert.equal(r.coverage.status, 'complete', 'a cut-off last line only means a session is still running');

  const { appendFileSync } = await import('node:fs');
  appendFileSync(join(h, file), '\n' + jsonl(museTurn('s', 9, '2026-12-07T11:00:00Z', 'muse-spark-1.3', u(10, 1))));
  const damaged = await read('muse');
  assert.equal(damaged.coverage.status, 'partial');
  assert.match(damaged.coverage.reasons[0], /1 usage record could not be read/);
});

test('Muse Code: MUSE_DATA_DIR and XDG_DATA_HOME', async (t) => {
  const h = home(t, { 'custom/sessions/2026/12/07/s/session.jsonl': jsonl(museTurn('s', 1, '2026-12-07T10:00:00Z', 'muse-spark-1.3', { input_tokens: 5, output_tokens: 1 })) });
  assert.equal(muse.detect(), false);
  process.env.MUSE_DATA_DIR = join(h, 'custom');
  t.after(() => { delete process.env.MUSE_DATA_DIR; });
  assert.equal(muse.detect(), true);
  assert.equal((await read('muse')).tokens.total, 6);
});

test('a yearly recap counts only its own year for each new tool', { skip }, async (t) => {
  home(t);
  const all = {}, year = {}, last = {};
  for (const k of Object.keys(PARSERS)) {
    all[k] = await read(k);
    year[k] = clipToYear(await read(k, Y2026), 2026);
  }
  for (const k of Object.keys(PARSERS)) last[k] = clipToYear(await read(k, { since: '2025-01-01', until: '2025-12-31' }), 2025);
  assert.deepEqual(Object.fromEntries(Object.entries(year).map(([k, r]) => [k, [r.sessions, r.tokens.total]])),
    { copilot: [1, 4500], grok: [1, 1200], cline: [1, 1260], muse: [1, 33_550] });
  for (const k of Object.keys(PARSERS)) {
    assert.ok(year[k].daily.every(d => d.date.startsWith('2026-')), k);
    assert.equal(year[k].tokens.total + last[k].tokens.total, all[k].tokens.total, `${k}: the two years make up the whole`);
    near(year[k].cost_usd + last[k].cost_usd, all[k].cost_usd, `${k} cost`);
    assert.ok(year[k].modelBreakdown.length > 0, `${k}: models kept`);
  }
});

test('the whole program: report counts everything, recap one year, all four tools named', { skip }, (t) => {
  const h = home(t);
  const cwd = mkdtempSync(join(tmpdir(), 'sp-new-'));
  const bin = fileURLToPath(new URL('../../bin/stackpulse.js', import.meta.url));
  const run = (...args) => execFileSync(process.execPath, [bin, ...args], { cwd, encoding: 'utf-8', env: { ...process.env, HOME: h, USERPROFILE: h, NO_COLOR: '1', COLUMNS: '100' } });
  const out = run('--yes');
  for (const name of ['Copilot CLI', 'Grok Build', 'Muse Code', 'Cline']) assert.match(out, new RegExp(`${name}\\s+2\\s`), name);
  assert.match(out, /4 tools detected . 13 not found/);
  const html = readFileSync(join(cwd, 'stackpulse.html'), 'utf-8');
  for (const name of ['Muse Spark 1.3', 'Muse Wonder 1.0', 'Grok 4.7', 'Opus 5.6', 'GPT-6.2 Sol']) assert.ok(html.includes(name), name);
  const recap = run('--recap', '2026');
  for (const name of ['Copilot CLI', 'Grok Build', 'Muse Code', 'Cline']) assert.match(recap, new RegExp(`${name}\\s+1\\s`), name);
});
