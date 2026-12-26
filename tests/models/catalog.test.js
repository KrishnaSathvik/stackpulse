import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayModelName, isRecognizedModel } from '../../src/models/catalog.js';

test('recognised families render without a hardcoded per-model table', () => {
  const cases = {
    'claude-opus-4-6': 'Opus 4.6',
    'claude-sonnet-4-5-20250929': 'Sonnet 4.5',
    'claude-haiku-4-5': 'Haiku 4.5',
    'claude-opus-4': 'Opus 4',
    'claude-3-5-sonnet-20241022': 'Sonnet 3.5',
    'claude-opus-7-2': 'Opus 7.2',               // a future release of a known family
    'gpt-5-codex': 'GPT-5 Codex',
    'gpt-5.5-codex-max': 'GPT-5.5 Codex Max',
    'gpt-4o-mini': 'GPT-4o Mini',
    'anthropic/claude-sonnet-4-5': 'Sonnet 4.5',
    'o4-mini': 'o4 Mini',
    'claude-opus-5-6': 'Opus 5.6',
    'claude-opus-5-6-fast': 'Opus 5.6 Fast',
    'claude-fable-5-2': 'Fable 5.2',
    'gpt-6.3-astra': 'GPT-6.3 Astra',
    'gpt-6-luna': 'GPT-6 Luna',
    'gemini-2.5-pro': 'Gemini 2.5 Pro',
    'gemini-4-argon': 'Gemini 4 Argon',
    'gemini-3.1-flash-lite': 'Gemini 3.1 Flash-Lite',
    'openrouter/google/gemini-2.5-pro': 'Gemini 2.5 Pro',
    'kimi-k3': 'Kimi K3',
    'kimi-k2.7-code': 'Kimi K2.7 Code',
    'gemini-helium': 'Gemini Helium',
    'gpt-5.3-codex-spark': 'GPT-5.3 Codex Spark',
    'claude-opus-5.6': 'Opus 5.6',               // Copilot and OpenRouter write a dot
    'anthropic/claude-sonnet-4.6': 'Sonnet 4.6',
    'claude-3.5-sonnet': 'Sonnet 3.5',
    'muse-spark-1.3': 'Muse Spark 1.3',
    'meta/muse-wonder-1.0': 'Muse Wonder 1.0',
    'muse-ember-1.1': 'Muse Ember 1.1',
    'muse-spark-1.3-contributor': 'Muse Spark 1.3 Contributor',
    'muse-glimmer-30b': 'Muse Glimmer 30B',
    'grok-4.7': 'Grok 4.7',
    'grok-4.5-build': 'Grok 4.5 Build',
    'grok-code-fast-1': 'Grok Code Fast 1',
    'qwen4-max': 'Qwen4 Max',
    'qwen3-coder-plus': 'Qwen3 Coder Plus',
    'qwen4-35b-a3b': 'Qwen4 35B A3B',
    'glm-5.4': 'GLM-5.4',
    'z-ai/glm-5.3-flash': 'GLM-5.3 Flash',
    'MiniMax-M4-Highspeed': 'MiniMax M4 Highspeed',
    'deepseek-v4-pro': 'DeepSeek V4 Pro',
    'deepseek-v4.1-flash-1214': 'DeepSeek V4.1 Flash 1214',
    'mistral-5-flash': 'Mistral 5 Flash',
    'devstral-2512': 'Devstral 2512',
    'mai-code-2-flash': 'MAI-Code 2 Flash',
  };
  for (const [id, label] of Object.entries(cases)) {
    assert.equal(displayModelName(id), label, id);
    assert.equal(isRecognizedModel(id), true, id);
  }
});

test('unrecognised IDs are shown exactly as recorded, never relabelled', () => {
  for (const id of [
    'claude-zephyr-9-1',          // looks like Claude, but not a known family
    'qwen',
    'qwen4-mystery',
    'grok-9-orbit',
    'muse-aria-2',
    'gpt-oss-120b',               // GPT prefix with an unknown suffix
    'gpt-5-codex-experimental',
    'gemini-exp-1206',
    'kimi-for-coding',
    'weird model (beta)',
    'モデル-1',
    'claude-opus-4-6-thinking-extended',
  ]) {
    assert.equal(displayModelName(id), id, id);
    assert.equal(isRecognizedModel(id), false, id);
  }
  assert.equal(displayModelName(null), 'Unknown model');
  assert.equal(displayModelName(''), 'Unknown model');
  assert.equal(displayModelName('unknown'), 'Unknown model');   // what the collector writes when a tool logged no model
});
