// Claude Code logs re-saved by other programs, and how collector warnings are shown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withHome, jsonl } from '../helpers/home.js';
import { normalizeCcusageReport, plainWarning, resolveCcusage } from '../../src/collectors/ccusage.js';

process.env.TZ = 'UTC';
const live = resolveCcusage().ok ? false : 'needs the installed collector';

const record = (sid, id, input) => ({ type: 'assistant', sessionId: sid, timestamp: '2026-10-20T10:00:00.000Z', requestId: 'r-' + id,
  message: { id: 'm-' + id, model: 'claude-opus-4-6', usage: { input_tokens: input, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } } });
// Same records, re-serialized the way a pretty-printer or Python's json.dumps would
const spaced = (o) => JSON.stringify(o).replace(/":/g, '": ').replace(/,"/g, ', "');

test('live: logs re-saved with extra spaces are counted (collectors before 20.1 skipped them)', { skip: live }, async (t) => {
  withHome(t, {
    '.claude/projects/p/compact.jsonl': jsonl(record('a', 1, 100)),
    '.claude/projects/p/spaced.jsonl': spaced(record('b', 2, 50)) + '\n',
  });
  const { parse } = await import('../../parsers/claude-code.js');
  const r = await parse();
  assert.equal(r.tokens.total, 150);
  assert.deepEqual(r.diagnostics, []);
});

test('collector warnings read as plain sentences; only left-out usage makes totals incomplete', () => {
  assert.deepEqual(plainWarning('kilo: skipped 1 input (invalid data)'),
    { message: '1 usage file could not be read and was skipped', incomplete: true });
  assert.deepEqual(plainWarning('antigravity: skipped 2 inputs (invalid data)'),
    { message: '2 usage files could not be read and were skipped', incomplete: true });
  assert.deepEqual(plainWarning('something new'), { message: 'something new', incomplete: true });
});

test('collector warnings are attached to the tool they name', () => {
  const r = normalizeCcusageReport({
    daily: [{ period: '2026-10-01', agents: [{ agent: 'antigravity', totalTokens: 10 }, { agent: 'codex', totalTokens: 5 }] }],
    // Real collector wording: the path contains ".gemini" — must still attach to Antigravity
    session: [], warnings: ["Skipping unreadable Antigravity database '/home/u/.gemini/antigravity/conversations/a.db': Failed to inspect Antigravity database: file is not a database (code 26)"],
  });
  assert.equal(r.tools.antigravity.diagnostics[0].code, 'collector-warning');
  assert.deepEqual(r.tools.codex.diagnostics, []);
  assert.equal(r.sources.antigravity.status, 'partial');
  assert.equal(r.sources.gemini.status, 'absent', 'not blamed on Gemini because of the path');
  assert.equal(r.diagnostics.length, 1);
});
