/**
 * parsers/cline.js
 * Cline: the editor extension (VS Code, Insiders, Cursor, Windsurf, VSCodium) and the Cline CLI,
 * via the pinned ccusage collector (see src/collectors/ccusage.js).
 * Source: globalStorage/saoudrizwan.claude-dev/tasks/<id>/ui_messages.json and ~/.cline/data.
 * Data: sessions, tokens incl. cache, models, daily heatmap, and the cost Cline recorded.
 *       Requests saved without a model name (older versions) are left out by the collector.
 */

import { existsSync, readdirSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import { parseTaskHistoryTool, vscodeUserDirs } from './vscode-task-history.js';
import { collectorWithFallback } from '../src/collectors/ccusage.js';

const EXTENSION_ID = 'saoudrizwan.claude-dev';

export function detect(opts = {}) {
  const home = opts.home || homedir();
  const roots = (process.env.CLINE_DATA_DIR || '').split(',').map(x => x.trim()).filter(Boolean);
  if ([...roots, join(home, '.cline', 'data')].some(existsSync)) return true;
  if (vscodeUserDirs(home).some(d => existsSync(join(d, 'globalStorage', EXTENSION_ID)))) return true;
  return ['.vscode', '.vscode-insiders', '.cursor', '.windsurf'].some(dir => {
    try { return readdirSync(join(home, dir, 'extensions')).some(e => e.toLowerCase().startsWith(EXTENSION_ID + '-')); }
    catch { return false; }
  });
}

/**
 * One source per scan: the collector's request records (tokens, models, cost). Only when
 * it finds none does Cline's own task list stand in (tokens and cost, no models), so
 * nothing is counted twice.
 */
export async function parse(opts = {}) {
  return collectorWithFallback('cline',
    () => parseTaskHistoryTool({ tool: 'cline', extensionId: EXTENSION_ID }, opts), opts);
}
