// List prices for the models people are most likely to have used lately, per million
// tokens (input / output / cached input), checked against the makers' own pricing pages
// on 2026-12-25. Runs the real pinned collector with StackPulse's own config.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withHome, jsonl } from '../helpers/home.js';
import { normalizeCcusageReport, resolveCcusage, runCcusage } from '../../src/collectors/ccusage.js';

process.env.TZ = 'UTC';
const found = resolveCcusage();
const skip = !found.ok && found.reason;

const CLAUDE = {
  'claude-opus-5-6': [4, 20, 0.2], 'claude-sonnet-5-6': [2, 10, 0.1], 'claude-haiku-5-5': [0.1, 0.5, 0.01],
  'claude-fable-5-2': [8, 40, 0.2],
};
const GPT = {
  'gpt-6.3-astra': [8, 40, 0.4], 'gpt-6.2-astra': [8, 40, 0.4], 'gpt-6.2-sol': [2, 10, 0.1], 'gpt-6.1-sol': [2, 10, 0.1],
  'gpt-6.1-terra': [1, 5, 0.05], 'gpt-6-luna': [0.1, 0.5, 0.01], 'gpt-5.6-sol': [5, 30, 0.5],
};
// Read through Cline's log format, which records any maker's model.
const OTHERS = {
  'muse-wonder-1.0': [4, 20, 0.2], 'muse-spark-1.3': [1.25, 4.25, 0.15], 'muse-spark-1.2': [1.25, 4.25, 0.15], 'muse-spark-1.1': [1.25, 4.25, 0.15],
  'meta/muse-spark-1.3': [1.25, 4.25, 0.15], 'muse-spark-1.3-contributor': [0.1, 0.2, 0.002],
  'muse-ember-1.1': [0.07, 0.35, 0.002], 'muse-ember-1.0': [0.1, 0.5, 0.004],
  'grok-4.7': [2, 6, 0.5], 'grok-4.6': [2, 6, 0.5], 'grok-4.5': [2, 6, 0.3],
  'qwen4-max': [1.5, 4.5, 0.075], 'glm-5.4': [1.4, 4.4, 0.26], 'glm-5.3-flash': [0.15, 0.5, 0.03], 'MiniMax-M4': [0.8, 3.1, 0.05],
  'gemini-helium': [1.5, 7.5, 0.075], 'gemini-4-carbon': [4, 20, 0.2], 'mai-code-1.1-flash': [0.2, 1.2, 0.02],
  'claude-opus-5.6': [4, 20, 0.2], 'anthropic/claude-sonnet-5.6': [2, 10, 0.1],
};
const N = 10_000;   // small enough to stay below every long-context price step

async function costs(t, { claude = {}, gpt = {}, others = {}, config } = {}) {
  let i = 0;
  const files = {};
  for (const m of Object.keys(claude)) {
    const id = `s${++i}`;
    files[`.claude/projects/p/${id}.jsonl`] = jsonl({ type: 'assistant', sessionId: id, timestamp: '2026-12-22T10:00:00.000Z', requestId: 'r' + i,
      message: { id: 'm' + i, model: m, usage: { input_tokens: N, output_tokens: N, cache_creation_input_tokens: 0, cache_read_input_tokens: N } } });
  }
  for (const m of Object.keys(gpt)) {
    const id = `c${++i}`, ts = `2026-12-22T1${i % 10}:00:00.000Z`;
    const u = { input_tokens: 2 * N, cached_input_tokens: N, output_tokens: N + i, reasoning_output_tokens: 0, total_tokens: 3 * N + i };
    files[`.codex/sessions/2026/12/22/rollout-${id}.jsonl`] = jsonl(
      { timestamp: ts, type: 'session_meta', payload: { id, cwd: '/w' } },
      { timestamp: ts, type: 'turn_context', payload: { model: m } },
      { timestamp: ts, type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: u, total_token_usage: u } } });
  }
  for (const m of Object.keys(others)) {
    files[`.cline/data/tasks/o${++i}/ui_messages.json`] = [{ ts: Date.parse('2026-12-22T12:00:00Z') + i, type: 'say', say: 'api_req_started', modelInfo: { modelId: m, providerId: 'x', mode: 'act' },
      text: JSON.stringify({ tokensIn: N, tokensOut: N, cacheReads: N, cacheWrites: 0 }) }];
  }
  withHome(t, files);
  delete process.env.CLAUDE_CONFIG_DIR; delete process.env.CODEX_HOME;
  const { tools } = normalizeCcusageReport(await runCcusage(config ? { configPath: config } : {}));
  return Object.fromEntries(Object.values(tools).flatMap(x => x.modelBreakdown).map(m => [m.model, m]));
}

test('recent models are priced at their published rates', { skip }, async (t) => {
  const got = await costs(t, { claude: CLAUDE, gpt: GPT, others: OTHERS });
  for (const [id, [input, output, cached]] of Object.entries({ ...CLAUDE, ...GPT, ...OTHERS })) {
    const m = got[id];
    assert.ok(m, `${id} is reported`);
    const expected = (input * N + cached * N + output * (m.tokens - 2 * N)) / 1e6;
    assert.ok(Math.abs(m.cost_usd - expected) < 1e-6, `${id}: ${m.cost_usd} vs ${expected}`);
  }
});

// When this fails, the collector has caught up: delete that entry from ccusage-isolated.json.
test('prices StackPulse adds itself are still needed', { skip }, async (t) => {
  const own = JSON.parse(readFileSync(new URL('../../src/collectors/ccusage-isolated.json', import.meta.url))).defaults.pricingOverrides;
  const { writeFileSync, mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const config = join(mkdtempSync(join(tmpdir(), 'sp-config-')), 'empty.json');
  writeFileSync(config, '{}');
  const got = await costs(t, { others: own, config });
  for (const [id, p] of Object.entries(own)) {
    const ours = N * (p.inputCostPerToken + p.outputCostPerToken + p.cacheReadInputTokenCost);
    assert.ok(got[id].cost_usd == null || Math.abs(got[id].cost_usd - ours) > 1e-6, `${id} is now priced correctly by the collector`);
  }
});
