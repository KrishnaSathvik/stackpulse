/**
 * parsers/grok.js
 * Grok Build (the official Grok coding CLI) usage via the pinned ccusage collector
 * (see src/collectors/ccusage.js).
 * Source: ~/.grok/sessions/<folder>/<session>/updates.jsonl. Only finished turns are recorded there.
 * Data: sessions, tokens incl. cache, models, daily heatmap, and the cost Grok recorded
 *       (older turns without one are estimated).
 */

import { existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import { parseFromCcusage } from '../src/collectors/ccusage.js';

export function detect() {
  // A community tool also uses ~/.grok, but only Grok Build keeps a sessions folder.
  return existsSync(join(process.env.GROK_HOME || join(homedir(), '.grok'), 'sessions'));
}

export async function parse(opts = {}) {
  return parseFromCcusage('grok', opts);
}
