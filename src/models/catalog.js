/**
 * src/models/catalog.js
 * Display names for model IDs discovered in local session data.
 *
 * Discovery is data-driven: whatever ID a tool recorded is kept verbatim as
 * `model`. This module only derives a friendlier label when the ID matches a
 * recognised family pattern (Claude, GPT-n, Muse, Grok, Qwen, …), so new
 * versions of known families render without code changes. Anything else
 * is shown exactly as recorded — an unrecognised ID is never relabelled as if
 * we knew what it was.
 */

const DATE_SUFFIX = /-(\d{8}|\d{4}-\d{2}-\d{2})$/;

// Suffix words we can name confidently within a recognised family.
const SUFFIX_WORDS = {
  codex: 'Codex', mini: 'Mini', nano: 'Nano', pro: 'Pro', max: 'Max', turbo: 'Turbo', high: 'High', low: 'Low',
  fast: 'Fast', astra: 'Astra', sol: 'Sol', terra: 'Terra', luna: 'Luna', cyber: 'Cyber', spark: 'Spark',
  argon: 'Argon', carbon: 'Carbon', neon: 'Neon', hydrogen: 'Hydrogen', helium: 'Helium', titanium: 'Titanium',
  flash: 'Flash', lite: 'Lite', preview: 'Preview',
};
// The words these other families add to a version number.
const MORE_WORDS = {
  ...SUFFIX_WORDS, flashx: 'FlashX', plus: 'Plus', coder: 'Coder', code: 'Code', build: 'Build', highspeed: 'Highspeed',
  thinking: 'Thinking', reasoning: 'Reasoning', reasoner: 'Reasoner', chat: 'Chat', non: 'Non', beta: 'Beta', open: 'Open', latest: 'Latest',
  instruct: 'Instruct', next: 'Next', air: 'Air', small: 'Small', medium: 'Medium', large: 'Large', contributor: 'Contributor',
  wonder: 'Wonder', ember: 'Ember', glimmer: 'Glimmer',
};
const CLAUDE = 'fable|mythos|opus|sonnet|haiku';

const label = (parts, words = SUFFIX_WORDS) => {
  const list = parts.split('-').filter(Boolean);
  return list.every(w => words[w]) ? list.map(w => words[w]) : null;
};
/** Like label(), and also takes version numbers and sizes: 1.3, 0309, 30b, a22b. */
const labelWithNumbers = (parts) => {
  const list = parts.split('-').filter(Boolean)
    .map(w => MORE_WORDS[w] ?? (/^[vr]?\d+(\.\d+)*$/.test(w) || /^a?\d+(\.\d+)?b$/.test(w) ? w.toUpperCase() : null));
  return list.length && list.every(Boolean) ? list.join(' ').replace('Non Reasoning', 'Non-Reasoning') : null;
};

const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);

const RULES = [
  // claude-opus-4-6, claude-opus-5.5 (Copilot, OpenRouter), claude-sonnet-4-5-20250929, claude-opus-4, claude-opus-5-6-fast
  [new RegExp(`^claude-(${CLAUDE})-(\\d+)(?:[-.](\\d{1,2}))?(-fast)?$`),
    (m) => `${cap(m[1])} ${m[2]}${m[3] ? '.' + m[3] : ''}${m[4] ? ' Fast' : ''}`],
  // claude-3-5-sonnet, claude-3.5-sonnet, claude-3-opus
  [new RegExp(`^claude-(\\d+)(?:[-.](\\d{1,2}))?-(${CLAUDE})$`),
    (m) => `${cap(m[3])} ${m[1]}${m[2] ? '.' + m[2] : ''}`],
  // gemini-2.5-pro, gemini-4-argon, gemini-3.1-flash-lite, gemini-helium
  [/^gemini-(\d+(?:\.\d+)?)((?:-[a-z]+)+)$/,
    (m) => { const s = label(m[2]); return s ? ['Gemini', m[1], ...s].join(' ').replace('Flash Lite', 'Flash-Lite') : null; }],
  [/^gemini-(helium|titanium)$/, (m) => `Gemini ${cap(m[1])}`],
  // kimi-k3, kimi-k3.1-pro, kimi-k2.7-code
  [/^kimi-k(\d+(?:\.\d+)?)((?:-[a-z]+)*)$/,
    (m) => { const s = label(m[2], MORE_WORDS); return s ? ['Kimi K' + m[1], ...s].join(' ') : null; }],
  // gpt-5, gpt-5.5-codex-max, gpt-4o-mini, gpt-4.1
  [/^gpt-(\d+(?:\.\d+)?o?)((?:-[a-z]+)*)$/,
    (m) => { const s = label(m[2]); return s ? ['GPT-' + m[1], ...s].join(' ') : null; }],
  // o3, o4-mini, o1-pro
  [/^(o\d)((?:-[a-z]+)*)$/,
    (m) => { const s = label(m[2]); return s ? [m[1], ...s].join(' ') : null; }],
  // muse-spark-1.3, muse-wonder-1.0, muse-glimmer-30b
  [/^muse-((?:wonder|spark|ember|glimmer)(?:-.+)?)$/, (m) => { const s = labelWithNumbers(m[1]); return s && `Muse ${s}`; }],
  // grok-4.7, grok-4.5-build, grok-code-fast-1
  [/^grok-(.+)$/, (m) => { const s = labelWithNumbers(m[1]); return s && `Grok ${s}`; }],
  // qwen4-max, qwen3-coder-plus, qwen4-35b-a3b
  [/^qwen(\d+(?:\.\d+)?)?(-.+)?$/, (m) => {
    const s = m[2] ? labelWithNumbers(m[2]) : '';
    return s == null || !(m[1] || s) ? null : [`Qwen${m[1] ?? ''}`, s].filter(Boolean).join(' '); }],
  // glm-5.4, glm-5.3-flash
  [/^glm-(\d+(?:\.\d+)?)(-.+)?$/, (m) => { const s = m[2] ? labelWithNumbers(m[2]) : ''; return s == null ? null : [`GLM-${m[1]}`, s].filter(Boolean).join(' '); }],
  // minimax-m4, MiniMax-M4-Highspeed
  [/^minimax-m(\d+(?:\.\d+)?)(-.+)?$/, (m) => { const s = m[2] ? labelWithNumbers(m[2]) : ''; return s == null ? null : [`MiniMax M${m[1]}`, s].filter(Boolean).join(' '); }],
  // deepseek-flash, deepseek-v4-pro, deepseek-v4.1-flash-1214
  [/^deepseek-(.+)$/, (m) => { const s = labelWithNumbers(m[1]); return s && `DeepSeek ${s}`; }],
  // mistral-5-flash, mistral-large-4, devstral-2512, codestral-latest
  [/^(mistral|devstral|codestral)-(.+)$/, (m) => { const s = labelWithNumbers(m[2]); return s && `${cap(m[1])} ${s}`; }],
  // mai-code-2-flash (Copilot)
  [/^mai-code-(.+)$/, (m) => { const s = labelWithNumbers(m[1]); return s && `MAI-Code ${s}`; }],
];

/** True when the ID matches a recognised family pattern. */
export function isRecognizedModel(id) {
  return displayModelName(id) !== id && typeof id === 'string' && id !== '';
}

/**
 * @param {string|null|undefined} id raw model identifier from the source
 * @returns {string} friendly label for recognised families, otherwise the raw ID
 */
export function displayModelName(id) {
  if (!id || typeof id !== 'string' || id === 'unknown') return 'Unknown model';
  // Provider prefixes ("anthropic/claude-…") are dropped only when the rest is recognised.
  const bare = id.split('/').pop().replace(DATE_SUFFIX, '').toLowerCase();
  for (const [re, fmt] of RULES) {
    const m = bare.match(re);
    if (!m) continue;
    const name = fmt(m);
    if (name) return name;
  }
  return id;
}
