/**
 * parsers/copilot.js
 * GitHub Copilot CLI usage via the pinned ccusage collector (see src/collectors/ccusage.js).
 * Source: ~/.copilot/session-state/<session>/events.jsonl, plus ~/.copilot/otel when that
 *         export is turned on. Editor completions and chat are not in these files.
 * Data: sessions, tokens incl. cache, models, daily heatmap. Cost is what GitHub charged in
 *       AI credits ($0.01 each) where the session logged it, otherwise an estimate.
 */

import { existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import { parseFromCcusage } from '../src/collectors/ccusage.js';

export function detect() {
  const root = process.env.COPILOT_HOME || join(homedir(), '.copilot');
  // Other Copilot apps also create ~/.copilot, so look for the CLI's own records.
  return [join(root, 'session-state'), join(root, 'otel'), process.env.COPILOT_OTEL_FILE_EXPORTER_PATH].filter(Boolean).some(existsSync);
}

export async function parse(opts = {}) {
  return parseFromCcusage('copilot', opts);
}
