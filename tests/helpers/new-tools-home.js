// Made-up usage for the tools added in 3.7.0, in each tool's own format. Each has some
// usage in 2025 and some in 2026, so a yearly recap can be told apart from the full report.
import { jsonl } from './home.js';

const ms = (iso) => Date.parse(iso);

const copilotRecord = (session, sequence, timestamp, usage) => ({ type: 'session.usage_record', id: `${session}-${sequence}`, timestamp, parentId: null,
  data: { usage: { interactionType: 'conversation-agent', reasoningTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0,
    accounting: { sourceSessionId: session, sequence, usageId: `u-${session}-${sequence}` }, ...usage } } });

const grokTurn = (id, iso, model, usage) => ({ timestamp: ms(iso) / 1000, method: '_x.ai/session/update', params: { sessionId: id,
  update: { sessionUpdate: 'turn_completed', prompt_id: `${id}-${iso}`, stop_reason: 'end_turn', agent_result: null,
    usage: { ...usage, modelUsage: { [model]: usage } } }, _meta: { agentTimestampMs: ms(iso) } } });

const clineRequest = (iso, modelId, tokensIn, tokensOut, cacheReads, cacheWrites, cost) => ({ ts: ms(iso), type: 'say', say: 'api_req_started',
  modelInfo: { modelId, providerId: 'anthropic', mode: 'act' }, text: JSON.stringify({ tokensIn, tokensOut, cacheReads, cacheWrites, cost }) });

export const museTurn = (session, sequence, iso, model, usage, extra = {}) => ({ schema_version: 1, id: `${session}-r${sequence}`,
  stream: { kind: 'session', id: session }, sequence, recorded_at: ms(iso) * 1000, record_type: 'event', payload_type: 'runtime.session',
  payload_schema_version: 1, payload: { kind: 'run', run_id: `run-${session}`, event: { kind: 'model_completed', usage, duration_ms: 1000, model, ...extra } } });
const museUsage = (input, cached, output, reasoning = 0) => ({ input_tokens: input, output_tokens: output, cached_tokens: cached,
  cache_read_tokens: cached, cache_write_tokens: 0, reasoning_tokens: reasoning });

export const NEW_TOOLS_HOME = {
  // Copilot CLI: one receipt with GitHub's own charge (2.5 credits = $0.025), one without
  '.copilot/session-state/cp-2026/events.jsonl': jsonl(
    copilotRecord('cp-2026', 1, '2026-12-01T10:00:00.000Z', { model: 'claude-opus-5.6', inputTokens: 1200, outputTokens: 100, cacheReadTokens: 1000, cacheWriteTokens: 100, copilotUsage: { totalNanoAiu: 2.5e9 } }),
    copilotRecord('cp-2026', 2, '2026-12-02T10:00:00.000Z', { model: 'gpt-6.2-sol', inputTokens: 3000, outputTokens: 200, cacheReadTokens: 2000 })),
  '.copilot/session-state/cp-2025/events.jsonl': jsonl(
    copilotRecord('cp-2025', 1, '2025-11-10T10:00:00.000Z', { model: 'claude-sonnet-4.5', inputTokens: 500, outputTokens: 50 })),
  // Grok Build: 1 tick = 1e-10 USD
  '.grok/sessions/%2Fw/gk-2026/updates.jsonl': jsonl(
    grokTurn('gk-2026', '2026-12-03T10:00:00.000Z', 'grok-4.7', { inputTokens: 1000, cachedReadTokens: 400, outputTokens: 200, reasoningTokens: 50, totalTokens: 1200, costUsdTicks: 50_000_000 })),
  '.grok/sessions/%2Fw/gk-2025/updates.jsonl': jsonl(
    grokTurn('gk-2025', '2025-12-20T10:00:00.000Z', 'grok-code-fast-1', { inputTokens: 700, cachedReadTokens: 0, outputTokens: 100, reasoningTokens: 0, totalTokens: 800, costUsdTicks: 10_000_000 })),
  // Cline: extension tasks and a CLI session. The last request has no model name, so it can't be counted.
  '.config/Code/User/globalStorage/saoudrizwan.claude-dev/tasks/cl-2026/ui_messages.json': [
    clineRequest('2026-12-04T10:00:00.000Z', 'claude-opus-5-6', 100, 20, 500, 10, 0.002),
    clineRequest('2026-12-04T10:05:00.000Z', 'anthropic/claude-opus-5.6', 100, 20, 500, 10, 0.002),
    { ...clineRequest('2026-12-04T10:06:00.000Z', 'x', 9999, 9999, 0, 0, 1), modelInfo: undefined }],
  '.cline/data/sessions/cl-cli/cl-cli.messages.json': { version: 1, sessionId: 'cl-cli', messages: [
    { role: 'user', content: 'hi', ts: ms('2025-10-01T10:00:00Z') },
    { role: 'assistant', id: 'a1', ts: ms('2025-10-01T10:00:05Z'), modelInfo: { id: 'claude-sonnet-4-5', provider: 'anthropic' },
      metrics: { inputTokens: 300, outputTokens: 40, cacheReadTokens: 200, cacheWriteTokens: 0, cost: 0.001 } }] },
  // Muse Code: a session with a delegated run beside it, repeated totals that must not count, and a 2025 session
  '.local/share/muse/sessions/2026/12/05/ms-2026/session.jsonl': jsonl(
    { ...museTurn('ms-2026', 0, '2026-12-05T10:00:00Z', 'x', {}), payload_type: 'runtime.session.metadata', payload: { kind: 'metadata', record: { model_id: 'muse-spark-1.3' } } },
    museTurn('ms-2026', 1, '2026-12-05T10:00:10Z', 'muse-spark-1.3', museUsage(27_000, 25_000, 400, 100)),
    museTurn('ms-2026', 1, '2026-12-05T10:00:10Z', 'muse-spark-1.3', museUsage(27_000, 25_000, 400, 100)),   // the same record again
    museTurn('ms-2026', 2, '2026-12-05T10:00:11Z', null, museUsage(27_000, 25_000, 400), { kind: 'goal_usage_attribution', note: 'model_completed' }),
    museTurn('ms-2026', 3, '2026-12-05T10:00:12Z', null, museUsage(5_000, 0, 50), { kind: 'workflow_child_lifecycle', note: 'model_completed' }),
    museTurn('ms-2026', 4, '2026-12-06T10:00:00Z', 'muse-wonder-1.0', museUsage(1_000, 0, 100))),
  '.local/share/muse/sessions/2026/12/05/ms-2026/subagent/child/session.jsonl': jsonl(
    museTurn('child', 1, '2026-12-05T10:00:12Z', 'muse-ember-1.1', museUsage(5_000, 0, 50))),
  '.local/share/muse/sessions/.msp-view-v1/2026/12/05/ms-2026/session.jsonl': jsonl(
    museTurn('view', 1, '2026-12-05T10:00:10Z', 'muse-spark-1.3', museUsage(27_000, 25_000, 400))),
  '.local/share/muse/sessions/2025/12/30/ms-2025/session.jsonl': jsonl(
    museTurn('ms-2025', 1, '2025-12-30T10:00:00Z', 'muse-spark-1.1', museUsage(2_000, 0, 100))),
};
