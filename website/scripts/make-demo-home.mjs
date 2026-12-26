#!/usr/bin/env node
// Builds a deterministic, entirely fictional HOME directory in each tool's real
// on-disk format, so the real StackPulse CLI can be run against it to produce
// website screenshots. No real usage data is involved.
//
//   node scripts/make-demo-home.mjs <empty-dir> [last day, default 2026-10-31] [--all]
//
// Tools: Claude Code, Codex, Gemini CLI, Cursor, Aider, and with --all also Copilot CLI,
// Grok Build, Muse Code and Cline (the other tools' data stays the same). 364 days,
// with tools picked up (and Aider dropped) at different points in the year.
// Needs Node 22.5+ (node:sqlite) for the Cursor database, and git for Aider.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const home = process.argv[2];
if (!home) { console.error('usage: make-demo-home.mjs <empty-dir>'); process.exit(2); }
if (existsSync(home) && readdirSync(home).length) { console.error(`${home} is not empty`); process.exit(2); }

// Seeded PRNG (mulberry32) so every run produces identical data.
let seed = 0x5eed1234;
const rand = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (a, b) => a + Math.floor(rand() * (b - a + 1));
const pick = (weighted) => { let r = rand() * weighted.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of weighted) { if ((r -= w) <= 0) return v; } return weighted[0][0]; };
const hex = (n) => Array.from({ length: n }, () => int(0, 15).toString(16)).join('');
const uuid = () => `${hex(8)}-${hex(4)}-4${hex(3)}-8${hex(3)}-${hex(12)}`;
const write = (rel, text) => { const f = join(home, rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, text); return f; };
const jsonl = (rows) => rows.map(r => JSON.stringify(r)).join('\n') + '\n';

const LAST = process.argv.slice(3).find(a => a !== '--all') || '2026-10-31';
const ALL = process.argv.includes('--all');
const END = Date.parse(`${LAST}T00:00:00Z`);
// A demo that runs into December also uses the models people moved to by then.
const recent = (date) => LAST > '2026-10-31' && date >= '2026-08-01';
const DAYS = 364;
// Day index from which each tool is in use (Aider stops at its `until`).
const SINCE = { claude: 45, codex: 170, gemini: 230, cursor: 0, aider: 0 }, AIDER_UNTIL = 190;
const days = Array.from({ length: DAYS }, (_, i) => new Date(END - (DAYS - 1 - i) * 86_400_000));
// Activity ramps up over the period, quieter weekends, a few days off.
const activity = (d, i) => {
  const weekend = d.getUTCDay() === 0 || d.getUTCDay() === 6;
  if (rand() < (weekend ? 0.55 : 0.08)) return 0;
  return (0.45 + 0.75 * (i / DAYS)) * (weekend ? 0.5 : 1);
};
const at = (d, h, m = 0, s = 0) => new Date(d.getTime() + ((h * 60 + m) * 60 + s) * 1000);

let claudeMsgs = 0, codexTurns = 0;

days.forEach((day, i) => {
  const level = activity(day, i);
  if (!level) return;
  const date = day.toISOString().slice(0, 10);

  // ── Claude Code: ~/.claude/projects/<project>/<session>.jsonl ─────────────
  if (i >= SINCE.claude) for (let s = 0, n = Math.max(1, Math.round(level * int(1, 4))); s < n; s++) {
    const sessionId = uuid();
    const project = pick([['-Users-demo-Projects-atlas-api', 3], ['-Users-demo-Projects-web-console', 2], ['-Users-demo-Projects-ml-pipeline', 1]]);
    const model = pick(recent(date) ? [['claude-sonnet-5-6', 4], ['claude-opus-5-6', 4], ['claude-haiku-5-5', 1]]
      : [['claude-sonnet-4-5-20250929', 5], ['claude-opus-4-6', 3], ['claude-haiku-4-5-20251001', 1]]);
    let t = at(day, int(9, 20), int(0, 59));
    const rows = [{ type: 'user', sessionId, timestamp: t.toISOString(), uuid: uuid(), message: { role: 'user', content: 'demo' } }];
    for (let m = 0, k = int(4, 14); m < k; m++) {
      t = new Date(t.getTime() + int(20, 240) * 1000);
      rows.push({ type: 'assistant', sessionId, timestamp: t.toISOString(), uuid: uuid(), requestId: `req_${hex(16)}`,
        message: { id: `msg_${hex(16)}`, role: 'assistant', model, usage: {
          input_tokens: int(40, 900), output_tokens: int(300, 3800),
          cache_creation_input_tokens: int(500, 9000), cache_read_input_tokens: int(15_000, 160_000) } } });
      claudeMsgs++;
    }
    write(`.claude/projects/${project}/${sessionId}.jsonl`, jsonl(rows));
  }

  // ── Codex: ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl ────────────────────
  if (i >= SINCE.codex && rand() < 0.7) {
    for (let s = 0, n = Math.max(1, Math.round(level * int(1, 2))); s < n; s++) {
      const id = uuid();
      const start = at(day, int(10, 21), int(0, 59));
      const stamp = start.toISOString().slice(0, 19).replace(/:/g, '-');
      const model = pick(recent(date) ? [['gpt-6.3-astra', 3], ['gpt-6.2-sol', 2]] : [['gpt-5-codex', 3], ['gpt-5.5', 2]]);
      const total = { input_tokens: 0, cached_input_tokens: 0, output_tokens: 0, reasoning_output_tokens: 0, total_tokens: 0 };
      const rows = [
        { timestamp: start.toISOString(), type: 'session_meta', payload: { id, timestamp: start.toISOString(), cwd: '/Users/demo/Projects/atlas-api', originator: 'codex_cli_rs', cli_version: '0.50.0' } },
        { timestamp: start.toISOString(), type: 'turn_context', payload: { cwd: '/Users/demo/Projects/atlas-api', model } },
      ];
      let t = start;
      for (let k = 0, turns = int(3, 10); k < turns; k++) {
        t = new Date(t.getTime() + int(30, 300) * 1000);
        const input = int(8_000, 60_000), cached = Math.floor(input * (0.5 + rand() * 0.4));
        const output = int(400, 4_000), reasoning = Math.floor(output * rand() * 0.6);
        const last = { input_tokens: input, cached_input_tokens: cached, output_tokens: output, reasoning_output_tokens: reasoning, total_tokens: input + output };
        for (const key of Object.keys(total)) total[key] += last[key];
        rows.push({ timestamp: t.toISOString(), type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { ...total }, last_token_usage: last } } });
        codexTurns++;
      }
      write(`.codex/sessions/${date.replace(/-/g, '/')}/rollout-${stamp}-${id}.jsonl`, jsonl(rows));
    }
  }

  // ── Gemini CLI: ~/.gemini/tmp/<hash>/chats/session-*.json ─────────────────
  if (i >= SINCE.gemini && rand() < 0.35) {
    const start = at(day, int(11, 19), int(0, 59));
    const messages = [];
    let t = start;
    for (let k = 0, turns = int(2, 8); k < turns; k++) {
      t = new Date(t.getTime() + int(20, 200) * 1000);
      messages.push({ id: `u${k}`, timestamp: t.toISOString(), type: 'user', content: 'demo' });
      const input = int(3_000, 30_000), output = int(300, 3_000), cached = Math.floor(input * rand() * 0.6), thoughts = int(0, 800);
      messages.push({ id: `g${k}`, timestamp: new Date(t.getTime() + 4000).toISOString(), type: 'gemini', content: 'ok',
        model: pick([['gemini-2.5-pro', 2], ['gemini-3-flash-preview', 1]]),
        tokens: { input, output, cached, thoughts, tool: 0, total: input + output + thoughts } });
    }
    const stamp = start.toISOString().slice(0, 16).replace(':', '-');
    write(`.gemini/tmp/${hex(12)}/chats/session-${stamp}-${hex(4)}.json`, JSON.stringify({
      sessionId: uuid(), projectHash: hex(12), startTime: start.toISOString(), lastUpdated: t.toISOString(), messages }));
  }
});

// ── Cursor: state.vscdb with composerData rows ──────────────────────────────
const cursorDir = process.platform === 'darwin' ? 'Library/Application Support/Cursor/User' : '.config/Cursor/User';
const cursorDb = join(home, cursorDir, 'globalStorage', 'state.vscdb');
mkdirSync(dirname(cursorDb), { recursive: true });
const db = new DatabaseSync(cursorDb);
db.prepare('CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)').run();
db.prepare('CREATE TABLE cursorDiskKV (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)').run();
const insert = db.prepare('INSERT INTO cursorDiskKV (key, value) VALUES (?, ?)');
let cursorComposers = 0;
days.forEach((day, i) => {
  if (!activity(day, i) || rand() > (i < 200 ? 0.6 : 0.3)) return;   // Cursor use tapers off
  for (let k = 0, n = int(1, 3); k < n; k++) {
    const id = uuid();
    insert.run(`composerData:${id}`, JSON.stringify({ _v: 3, composerId: id, createdAt: at(day, int(9, 22), int(0, 59)).getTime(), status: 'completed' }));
    for (let b = 0, bubbles = int(4, 20); b < bubbles; b++) insert.run(`bubbleId:${id}:${hex(8)}`, '{}');
    cursorComposers++;
  }
});
db.close();

// ── Aider: ~/Projects/<repo>/.aider.chat.history.md + attributed git commits ─
const repo = join(home, 'Projects', 'atlas-api');
mkdirSync(repo, { recursive: true });
const git = (args, env = {}) => execFileSync('git', ['-C', repo, ...args], { stdio: 'ignore',
  env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', ...env } });
git(['init', '-q']);
let history = '', commits = 0;
days.forEach((day, i) => {
  if (i >= AIDER_UNTIL || !activity(day, i) || rand() > 0.3) return;
  history += `\n# aider chat started at ${day.toISOString().slice(0, 10)} 10:00:00\n`;
  for (let k = 0, n = int(1, 3); k < n; k++) history += `\n#### refactor module ${k}\n> done\n`;
  writeFileSync(join(repo, `module-${commits}.js`), Array.from({ length: int(10, 80) }, (_, l) => `export const v${l} = ${l};`).join('\n') + '\n');
  git(['add', '.']);
  const when = at(day, 15).toISOString();
  git(['commit', '-qm', `aider: refactor module ${commits}`], { GIT_AUTHOR_NAME: 'Demo (aider)', GIT_AUTHOR_EMAIL: 'demo@example.com',
    GIT_COMMITTER_NAME: 'Demo', GIT_COMMITTER_EMAIL: 'demo@example.com', GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when });
  commits++;
});
writeFileSync(join(repo, '.aider.chat.history.md'), history);

// ── With --all: Copilot CLI, Grok Build, Muse Code and Cline, in the last few months ─
if (ALL) days.forEach((day, i) => {
  const level = activity(day, i);
  if (!level) return;
  const date = day.toISOString().slice(0, 10);
  const turns = (n, each) => { let t = at(day, int(9, 20), int(0, 59)); return Array.from({ length: n }, (_, k) => each(t = new Date(t.getTime() + int(20, 240) * 1000), k + 1)); };

  if (i >= 200 && rand() < 0.45) {
    const id = uuid(), model = pick([['claude-sonnet-5.6', 3], ['gpt-6.2-sol', 3], ['claude-opus-5.6', 1]]);
    write(`.copilot/session-state/${id}/events.jsonl`, jsonl(turns(int(4, 12), (t, sequence) => {
      const cacheReadTokens = int(12_000, 90_000), inputTokens = cacheReadTokens + int(800, 6_000), outputTokens = int(300, 3_000);
      return { type: 'session.usage_record', id: uuid(), timestamp: t.toISOString(), parentId: null, data: { usage: { model, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens: 0, reasoningTokens: 0,
        accounting: { sourceSessionId: id, sequence, usageId: uuid() }, copilotUsage: { totalNanoAiu: Math.round((inputTokens * 0.3 + outputTokens * 10) / 1e6 * 1e11) } } } };
    })));
  }
  if (i >= 280 && rand() < 0.4) {
    const sessionId = uuid(), model = date >= '2026-11-15' ? 'grok-4.7' : 'grok-4.6';
    write(`.grok/sessions/%2FUsers%2Fdemo%2FProjects%2Fatlas-api/${sessionId}/updates.jsonl`, jsonl(turns(int(2, 7), (t) => {
      const cachedReadTokens = int(20_000, 140_000), inputTokens = cachedReadTokens + int(2_000, 12_000), outputTokens = int(500, 5_000);
      const usage = { inputTokens, cachedReadTokens, outputTokens, reasoningTokens: 0, totalTokens: inputTokens + outputTokens,
        costUsdTicks: Math.round(((inputTokens - cachedReadTokens) * 2 + cachedReadTokens * 0.5 + outputTokens * 6) * 1e4) };
      return { timestamp: Math.floor(t.getTime() / 1000), params: { sessionId, update: { sessionUpdate: 'turn_completed', prompt_id: uuid(), stop_reason: 'end_turn', usage: { ...usage, modelUsage: { [model]: usage } } },
        _meta: { agentTimestampMs: t.getTime() } } };
    })));
  }
  if (date >= '2026-09-05' && rand() < 0.5) {
    const id = uuid(), model = date >= '2026-10-12' ? pick([['muse-spark-1.3', 4], ['muse-wonder-1.0', 2]]) : 'muse-spark-1.3';
    write(`.local/share/muse/sessions/${date.replace(/-/g, '/')}/${id}/session.jsonl`, jsonl(turns(int(4, 14), (t, sequence) => {
      const cached = int(15_000, 120_000);
      return { schema_version: 1, id: uuid(), stream: { kind: 'session', id }, sequence, recorded_at: t.getTime() * 1000, record_type: 'event', payload_type: 'runtime.session', payload_schema_version: 1,
        payload: { kind: 'run', run_id: uuid(), event: { kind: 'model_completed', model, duration_ms: int(900, 9_000), usage: { input_tokens: cached + int(900, 7_000), output_tokens: int(300, 3_500), cached_tokens: cached, cache_read_tokens: cached, cache_write_tokens: 0, reasoning_tokens: 0 } } } };
    })));
  }
  if (i >= 240 && rand() < 0.35) {
    const id = at(day, 12).getTime() + i, modelId = pick(recent(date) ? [['claude-sonnet-5-6', 3], ['qwen4-max', 2]] : [['claude-sonnet-4-5-20250929', 1]]);
    write(`${process.platform === 'darwin' ? 'Library/Application Support' : '.config'}/Code/User/globalStorage/saoudrizwan.claude-dev/tasks/${id}/ui_messages.json`, JSON.stringify(turns(int(3, 10), (t) => {
      const tokensIn = int(500, 5_000), tokensOut = int(300, 3_000), cacheReads = int(10_000, 80_000);
      return { ts: t.getTime(), type: 'say', say: 'api_req_started', modelInfo: { modelId, providerId: 'openrouter', mode: 'act' },
        text: JSON.stringify({ tokensIn, tokensOut, cacheReads, cacheWrites: 0, cost: (tokensIn * 2 + tokensOut * 8 + cacheReads * 0.1) / 1e6 }) };
    })));
  }
});

console.log(JSON.stringify({ home, claudeMsgs, codexTurns, cursorComposers, aiderCommits: commits }));
