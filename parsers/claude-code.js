/**
 * parsers/claude-code.js
 * Claude Code usage via the pinned ccusage collector (see src/collectors/ccusage.js).
 * Data: sessions (counted per session, never inferred from active days),
 *       tokens incl. cache, estimated cost with provenance, model breakdown, daily heatmap.
 */

import { existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import { parseFromCcusage } from '../src/collectors/ccusage.js';

export function detect() {
  const home = homedir();
  return [
    ...(process.env.CLAUDE_CONFIG_DIR || '').split(',').filter(Boolean).map(d => join(d.trim(), 'projects')),
    join(home, '.claude', 'projects'),
    join(home, '.config', 'claude', 'projects'),
  ].filter(Boolean).some(existsSync);
}

export async function parse(opts = {}) {
  return parseFromCcusage('claude_code', opts);
}
