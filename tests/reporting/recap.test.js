// The yearly recap: only that year counts, and the picture is safe and complete.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withHome, jsonl } from '../helpers/home.js';
import { buildRecap, clipToYear, defaultRecapYear, fmtTokens, generateRecapHTML, recapSvg, shareText } from '../../src/reporting/recap.js';
import { historyDays } from '../../parsers/aider.js';
import { resolveCcusage } from '../../src/collectors/ccusage.js';

const live = resolveCcusage().ok ? false : 'needs the installed collector';
const bin = fileURLToPath(new URL('../../index.js', import.meta.url));
const NOW = new Date(2026, 11, 25, 12);
const day = (date, totalTokens, sessions = 1) => ({ date, totalTokens, sessions });
const claude = (over = {}) => ({ tool: 'claude_code', sessions: 5, tokens_used: 1000, cost_usd: 12.4, cost: { kind: 'estimated', status: 'complete' },
  modelBreakdown: [{ model: 'claude-opus-5-6', displayName: 'Opus 5.6', tokens: 700_000 }, { model: 'claude-sonnet-5-6', displayName: 'Sonnet 5.6', tokens: 300_000 }],
  daily: [day('2026-03-01', 100_000), day('2026-03-02', 100_000), day('2026-03-03', 700_000, 2), day('2026-07-09', 100_000)],
  provenance: { adapter: 'ccusage' }, ...over });

test('default year: this year, or the one that just ended in January', () => {
  assert.equal(defaultRecapYear(new Date(2026, 11, 25)), 2026);
  assert.equal(defaultRecapYear(new Date(2027, 0, 3)), 2026);
  assert.equal(defaultRecapYear(new Date(2027, 1, 1)), 2027);
});

test('usage read without a date range is rebuilt from the days of that year', () => {
  const cursor = { tool: 'cursor', sessions: 9, tokens_used: null, cost_usd: null, daily: [day('2025-12-31', undefined, 4), day('2026-01-01', undefined, 5)] };
  assert.equal(clipToYear(cursor, 2026).sessions, 5);
  assert.equal(clipToYear(cursor, 2026).tokens_used, null);
  assert.equal(clipToYear(cursor, 2024), null, 'nothing that year');
  assert.equal(clipToYear({ tool: 'antigravity', sessions: 7, daily: [] }, 2026), null, 'undated usage belongs to no year');
  const roo = { tool: 'roocode', sessions: 2, tokens_used: 30, cost_usd: 3, tokens: { total: 30000 }, modelBreakdown: [],
    daily: [{ ...day('2025-05-01', 10_000), totalCost: 1 }, { ...day('2026-05-01', 20_000), totalCost: 2 }] };
  const r = clipToYear(roo, 2026);
  assert.deepEqual([r.sessions, r.tokens_used, r.cost_usd, r.tokens], [1, 20, 2, null]);
});

test('aider: prompts are dated by the chat they belong to', () => {
  const md = '# aider chat started at 2025-12-30 10:00:00\n\n#### old\n\n# aider chat started at 2026-02-01 09:00:00\n\n#### a\n> x\n#### b\n';
  assert.deepEqual(historyDays(md, { since: '2026-01-01', until: '2026-12-31' }), { '2026-02-01': 2 });
});

test('totals, streak, busiest day and month', () => {
  const r = buildRecap({ claude_code: claude(), cursor: { sessions: 3, daily: [day('2026-03-04', undefined, 3)] } }, { year: 2026, now: NOW });
  assert.equal(r.tokens, 1_000_000);
  assert.equal(r.sessions, 8);
  assert.equal(r.activeDays, 5);
  assert.equal(r.streak, 4, 'days of different tools join into one streak');
  assert.equal(r.busiestDay, '2026-03-03');
  assert.equal(r.busiestMonth, '03');
  assert.equal(r.cost, 12.4);
  assert.equal(r.costPartial, false, 'a tool with no tokens has nothing to price');
  assert.deepEqual(r.models.map(m => m.name), ['Opus 5.6', 'Sonnet 5.6']);
  assert.deepEqual(r.tools.map(t => t.name), ['Claude Code', 'Cursor']);
});

test('a cost with unpriced usage is marked as a minimum', () => {
  const r = buildRecap({ claude_code: claude({ cost: { kind: 'estimated', status: 'partial' } }) }, { year: 2026, now: NOW });
  assert.ok(recapSvg(r).includes('$12+'));
  assert.match(generateRecapHTML(r), /real figure is higher/);
});

test('without tokens or cost the picture leads with sessions', () => {
  const r = buildRecap({ cursor: { sessions: 1234, cost_usd: null, daily: [day('2026-03-04', undefined, 1234)] } }, { year: 2026, now: NOW });
  const html = generateRecapHTML(r);
  assert.ok(html.includes('sessions with AI coding tools') && html.includes('1,234'));
  assert.doesNotMatch(html, /id="toggle"|id="cost"/);
  assert.doesNotMatch(html, /NaN|undefined|Infinity|null/);
});

test('one cell per day, also in a leap year; the year in progress says how far it goes', () => {
  const cells = (y, now) => recapSvg(buildRecap({ claude_code: claude({ daily: [] }) }, { year: y, now })).match(/rx="3\.5"/g).length;
  assert.equal(cells(2026, NOW), 365);
  assert.equal(cells(2024, NOW), 366);
  assert.match(recapSvg(buildRecap({ claude_code: claude() }, { year: 2026, now: NOW })), /January 1 to December 25, 2026/);
  assert.match(recapSvg(buildRecap({ claude_code: claude() }, { year: 2026, now: new Date(2027, 0, 2) })), /The whole year/);
});

test('names from the machine are escaped, and the page loads nothing from the network', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const r = buildRecap({ claude_code: claude({ modelBreakdown: [{ displayName: evil, tokens: 5 }] }) }, { year: 2026, now: NOW, username: evil, title: evil });
  const html = generateRecapHTML(r);
  assert.ok(!html.includes('<img'));
  assert.doesNotMatch(html, /<(script|link|img)[^>]+(src|href)="https?:/);
});

test('the default look is black, white and blue, with green days and no brand colours', () => {
  const r = buildRecap({ claude_code: claude(), cursor: { sessions: 3, daily: [day('2026-03-04', undefined, 3)] } }, { year: 2026, now: NOW });
  const svg = recapSvg(r);
  const hue = (hex) => {
    const [R, G, B] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const max = Math.max(R, G, B);
    return max - Math.min(R, G, B) < 24 ? 'grey' : max === B ? 'blue' : max === G ? 'green' : 'warm';
  };
  const fills = [...svg.matchAll(/(?:fill|stroke|stop-color)="(#[0-9A-Fa-f]{6})"/g)].map(m => hue(m[1]));
  assert.deepEqual([...new Set(fills)].sort(), ['blue', 'green', 'grey']);
  const days = [...svg.matchAll(/rx="3\.5" fill="(#[0-9A-Fa-f]{6})"/g)].map(m => hue(m[1]));
  assert.equal(days.filter(h => h === 'green').length, 5, 'one green cell per active day');
});

test('share text has the figures but never the cost', () => {
  const t = shareText(buildRecap({ claude_code: claude() }, { year: 2026, now: NOW }));
  assert.match(t, /My 2026 in AI coding: 1\.0M tokens, 5 sessions, 4 active days, a 3-day streak\./);
  assert.doesNotMatch(t, /\$|12\.4/);
  assert.equal(fmtTokens(1_234_000_000), '1.23B');
});

const usage = (sid, ts, input) => ({ type: 'assistant', sessionId: sid, timestamp: ts, requestId: 'r-' + sid,
  message: { id: 'm-' + sid, model: 'claude-opus-4-6', usage: { input_tokens: input, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } } });
const run = (home, args) => spawnSync(process.execPath, [bin, ...args], { cwd: home, encoding: 'utf-8', input: '',
  env: { ...process.env, FORCE_COLOR: undefined, HOME: home, USERPROFILE: home, TZ: 'UTC', NO_COLOR: '1', COLUMNS: '100' } });

test('live: --recap counts one year and writes its own file', { skip: live }, (t) => {
  const home = withHome(t, {
    '.claude/projects/p/a.jsonl': jsonl(usage('a', '2025-12-31T23:00:00.000Z', 5000)),
    '.claude/projects/p/b.jsonl': jsonl(usage('b', '2026-01-01T01:00:00.000Z', 3000)),
  });
  const r = run(home, ['--recap', '2026', '--username', '@me', '--theme', 'light']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /2026 only/);
  assert.match(r.stdout, /Claude Code\s+1\s+3K|Claude Code\s+1\s+3\.0K/);
  const html = readFileSync(join(home, 'stackpulse-2026.html'), 'utf-8');
  assert.ok(html.includes('>3.0K<') && html.includes('@me') && !html.includes('8.0K'));
  assert.ok(!existsSync(join(home, 'stackpulse.html')));

  const none = run(home, ['--recap', '2024']);
  assert.equal(none.status, 1);
  assert.match(none.stderr, /No usage from 2024 was found/);
  assert.match(run(home, ['--recap', 'soon']).stderr, /--recap takes a year/);
  assert.match(run(home, ['--recap', '--config', 'x.yaml']).stderr, /cannot be used with --config/);
  assert.equal(run(home, ['--recap', '2025', '-o', 'mine']).status, 0);
  assert.ok(existsSync(join(home, 'mine.html')), '-o names the file');
});
