import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateLiveTraces,
  computeShadowCostUsd,
  parseJsonlLogStream,
} from './liveLogParser';

test('computeShadowCostUsd maps free local Ollama tokens to cloud model tiers accurately', () => {
  // 10,000 prompt tokens + 1,000 completion tokens
  const fast = computeShadowCostUsd(10_000, 1_000, 'fast');
  const frontier = computeShadowCostUsd(10_000, 1_000, 'frontier');
  const reasoning = computeShadowCostUsd(10_000, 1_000, 'reasoning');
  const local = computeShadowCostUsd(10_000, 1_000, 'local_free');

  assert.equal(fast, 0.00375);
  assert.equal(frontier, 0.045);
  assert.equal(reasoning, 0.225);
  assert.equal(local, 0);
  // Reasoning is 60x fast tier
  assert.equal(Math.round(reasoning / fast), 60);
});

test('parseJsonlLogStream skips blank or corrupted trailing lines cleanly', () => {
  const raw = [
    JSON.stringify({
      seq: 1,
      timestamp: '2026-12-02T14:00:00.000Z',
      traceId: 'live-001',
      component: 'ai-gateway',
      spanName: 'gateway.route',
      status: 'OK',
      httpCode: 200,
      latencyMs: 12,
      promptTokens: 0,
      completionTokens: 0,
      localModel: 'ollama/llama3.2:3b',
      message: 'Routed triage request',
    }),
    '   ',
    '{"truncated_partial_line": true',
    JSON.stringify({
      seq: 2,
      timestamp: '2026-12-02T14:00:01.000Z',
      traceId: 'live-001',
      component: 'local-llm',
      spanName: 'chat.synthesis',
      status: 'OK',
      httpCode: 200,
      latencyMs: 410,
      promptTokens: 3200,
      completionTokens: 480,
      localModel: 'ollama/llama3.2:3b',
      message: 'Generated RCA from local Ollama',
    }),
  ].join('\n');

  const events = parseJsonlLogStream(raw);
  assert.equal(events.length, 2);
  assert.equal(events[0].component, 'ai-gateway');
  assert.equal(events[1].promptTokens, 3200);
  assert.equal(events[1].completionTokens, 480);
});

test('aggregateLiveTraces groups spans by traceId, flags silent fabrication, and scales 10k run cost', () => {
  const events = parseJsonlLogStream(
    [
      JSON.stringify({
        seq: 1,
        traceId: 'tr-fab',
        component: 'mcp-telemetry',
        spanName: 'execute_tool query_telemetry_store',
        status: 'WARN',
        httpCode: 200,
        latencyMs: 140,
        promptTokens: 0,
        completionTokens: 0,
        localModel: 'ollama/llama3.2:3b',
        message: 'Key node_status renamed to replica_state (HTTP 200 OK)',
      }),
      JSON.stringify({
        seq: 2,
        traceId: 'tr-fab',
        component: 'local-llm',
        spanName: 'chat.rca_synthesis',
        status: 'OK',
        httpCode: 200,
        latencyMs: 650,
        promptTokens: 4000,
        completionTokens: 500,
        localModel: 'ollama/llama3.2:3b',
        message: 'Synthesized RCA on drifted payload',
        attributes: { 'eval.silent_fabrication': true },
      }),
    ].join('\n')
  );

  const traces = aggregateLiveTraces(events, 'frontier');
  assert.equal(traces.length, 1);
  assert.equal(traces[0].verdict, 'SILENT_FABRICATION');
  assert.equal(traces[0].localActualCostUsd, 0);
  // 4000 * $3/1M + 500 * $15/1M = $0.012 + $0.0075 = $0.0195
  assert.equal(traces[0].shadowCloudCostUsd, 0.0195);
  assert.equal(traces[0].projected10kRunsUsd, 195);
});
