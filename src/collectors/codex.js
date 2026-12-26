/**
 * src/collectors/codex.js
 * Service tier for Codex usage read through the pinned collector (ccusage).
 *
 * ccusage prices each Codex event at the tier the session recorded
 * (`thread_settings_applied`); where none is recorded it falls back to the
 * `service_tier` in today's ~/.codex/config.toml. Applying today's setting to older
 * usage presents a guess as a known cost. The collector therefore reads Codex through
 * a view of the Codex home without config.toml: recorded tiers are kept, and usage
 * with no recorded tier is costed at the standard rate. When config.toml sets another
 * tier, a second Codex-only pass measures how much of the cost depends on that
 * assumption, and the cost carries it.
 */

import { existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'fs';
import { homedir, tmpdir } from 'os';
import { join } from 'path';

const SESSION_DIRS = ['sessions', 'archived_sessions'];
// Tiers that cost the same as the standard rate in ccusage.
const STANDARD_TIERS = new Set(['default', 'standard', 'auto']);

/** The Codex home ccusage reads: CODEX_HOME, else ~/.codex. */
export function codexHome(env = process.env) {
  const dir = env.CODEX_HOME || join(env.HOME || env.USERPROFILE || homedir(), '.codex');
  return existsSync(dir) ? dir : null;
}

/** Top-level `service_tier` in config.toml, or null. Tables ([profiles.x]) are ignored. */
export function configuredServiceTier(home) {
  let text;
  try { text = readFileSync(join(home, 'config.toml'), 'utf-8'); } catch { return null; }
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) break;
    const m = line.match(/^\s*service_tier\s*=\s*["']([^"']+)["']/);
    if (m) return m[1].trim();
  }
  return null;
}

/** True when config.toml sets a tier whose price differs from the standard rate. */
export const tierChangesCost = (tier) => tier != null && !STANDARD_TIERS.has(tier.toLowerCase());

// ─── Temporary folders ───────────────────────────────────────────────────────
// Every folder StackPulse creates for the collector starts with this prefix, is
// private to the user (mkdtemp: 0700), and is removed:
//   - when the scan finishes or fails (cleanup() in a finally block),
//   - on exit, Ctrl+C or termination while a scan runs (handlers below),
//   - at the next scan, if a crash left one behind (sweepStaleTempDirs).
// Removal never follows links: the Codex view links to the real session folders,
// and fs.rm removes a link without touching what it points to.
export const TEMP_PREFIX = 'sp-codex-';
const live = new Set();
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
const removeAll = () => { for (const d of live) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } live.clear(); };
const onSignal = (sig) => { removeAll(); unwatch(); process.kill(process.pid, sig); };   // then the default action
const handlers = Object.fromEntries(SIGNALS.map(sig => [sig, () => onSignal(sig)]));
function watch() {
  process.on('exit', removeAll);
  for (const sig of SIGNALS) process.on(sig, handlers[sig]);
}
function unwatch() {
  process.removeListener('exit', removeAll);
  for (const sig of SIGNALS) process.removeListener(sig, handlers[sig]);
}

/** A private temporary directory (0700), removed by cleanup() or on exit or interruption. */
export function tempDir(name) {
  const dir = mkdtempSync(join(tmpdir(), TEMP_PREFIX + name + '-'));
  if (live.size === 0) watch();
  live.add(dir);
  return {
    dir,
    cleanup: () => {
      rmSync(dir, { recursive: true, force: true });
      live.delete(dir);
      if (live.size === 0) unwatch();
    },
  };
}

/**
 * Remove StackPulse temporary folders left behind by a crash: this user's, older than
 * `maxAgeMs` (so a scan running in another terminal is not disturbed).
 * Returns the names removed.
 */
export function sweepStaleTempDirs({ root = tmpdir(), maxAgeMs = 10 * 60_000, now = Date.now() } = {}) {
  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  const removed = [];
  let names;
  try { names = readdirSync(root); } catch { return removed; }
  for (const name of names) {
    if (!name.startsWith(TEMP_PREFIX)) continue;
    const dir = join(root, name);
    try {
      const st = lstatSync(dir);
      if (!st.isDirectory() || (uid != null && st.uid !== uid) || now - st.mtimeMs < maxAgeMs) continue;
      rmSync(dir, { recursive: true, force: true });
      removed.push(name);
    } catch { /* gone already, or not ours to remove */ }
  }
  return removed;
}

/**
 * A view of the Codex home with its session folders linked in and no config.toml.
 * Directory links follow the real folders, so nothing is copied. (Junctions on
 * Windows need no extra privileges.)
 */
export function codexViewWithoutConfig(home) {
  const t = tempDir('view');
  for (const d of SESSION_DIRS) {
    const target = join(home, d);
    if (existsSync(target)) symlinkSync(target, join(t.dir, d), process.platform === 'win32' ? 'junction' : 'dir');
  }
  return t;
}

/**
 * Environment for a pass that reads Codex only: home folders point at an empty
 * folder and other agents' location variables are unset (`undefined` removes a
 * variable; the collector rejects an explicit location that holds no data).
 */
export function codexOnlyEnv(codexDir, emptyDir) {
  const unset = ['CLAUDE_CONFIG_DIR', 'OPENCODE_DATA_DIR', 'GEMINI_DATA_DIR', 'QWEN_DATA_DIR', 'KIMI_DATA_DIR',
    'ANTIGRAVITY_DATA_DIR', 'KILO_DATA_DIR', 'PI_AGENT_DIR', 'COPILOT_HOME', 'COPILOT_OTEL_FILE_EXPORTER_PATH', 'GROK_HOME', 'CLINE_DATA_DIR'];
  return {
    CODEX_HOME: codexDir, HOME: emptyDir, USERPROFILE: emptyDir, XDG_DATA_HOME: emptyDir, XDG_CONFIG_HOME: emptyDir,
    ...Object.fromEntries(unset.map(k => [k, undefined])),
  };
}
