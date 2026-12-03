/**
 * Pure log parsing, shadow cloud pricing, and E2E trace aggregation for the
 * Local Docker + Ollama Live POC Console.
 */

export type LiveComponent =
  | 'agent-runtime'
  | 'ai-gateway'
  | 'local-llm'
  | 'mcp-telemetry';

export type LiveLogStatus = 'OK' | 'WARN' | 'FAILOVER' | 'BLOCKED' | 'ERROR';

export interface LiveLogEvent {
  seq: number;
  timestamp: string;
  traceId: string;
  component: LiveComponent;
  spanName: string;
  status: LiveLogStatus;
  httpCode: number;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  localModel: string;
  message: string;
  attributes?: Record<string, string | number | boolean>;
}

export type ShadowPricingTierId = 'fast' | 'frontier' | 'reasoning' | 'local_free';

export interface ShadowPricingTier {
  id: ShadowPricingTierId;
  label: string;
  exampleModels: string;
  inputPer1MUsd: number;
  outputPer1MUsd: number;
  note: string;
}

export const MODEL_PRICING_TIERS: ShadowPricingTier[] = [
  {
    id: 'fast',
    label: 'Fast Tier ($0.25 / $1.25 per 1M)',
    exampleModels: 'Gemini Flash / Haiku / GPT-4o-mini',
    inputPer1MUsd: 0.25,
    outputPer1MUsd: 1.25,
    note: 'Ideal for triage classification & high-volume routing.',
  },
  {
    id: 'frontier',
    label: 'Frontier Tier ($3.00 / $15.00 per 1M)',
    exampleModels: 'Claude Sonnet / GPT-4o / Gemini Pro',
    inputPer1MUsd: 3.0,
    outputPer1MUsd: 15.0,
    note: 'Standard synthesis tier — 12x pricier than fast tier.',
  },
  {
    id: 'reasoning',
    label: 'Reasoning Tier ($15.00 / $75.00 per 1M)',
    exampleModels: 'Opus / o3 / Heavy Reasoning',
    inputPer1MUsd: 15.0,
    outputPer1MUsd: 75.0,
    note: '60x pricier than fast tier — catastrophic inside runaway loops.',
  },
  {
    id: 'local_free',
    label: 'Local Ollama ($0.00 API Spend)',
    exampleModels: 'llama3.2:3b / qwen2.5:7b on Docker',
    inputPer1MUsd: 0,
    outputPer1MUsd: 0,
    note: 'Zero API cost on your laptop for live demos & dev iteration.',
  },
];

export function computeShadowCostUsd(
  promptTokens: number,
  completionTokens: number,
  tierId: ShadowPricingTierId
): number {
  const tier = MODEL_PRICING_TIERS.find((t) => t.id === tierId) ?? MODEL_PRICING_TIERS[1];
  const safePrompt = Math.max(0, Number.isFinite(promptTokens) ? promptTokens : 0);
  const safeCompletion = Math.max(0, Number.isFinite(completionTokens) ? completionTokens : 0);
  const cost =
    (safePrompt / 1_000_000) * tier.inputPer1MUsd +
    (safeCompletion / 1_000_000) * tier.outputPer1MUsd;
  return Number(cost.toFixed(6));
}

const VALID_COMPONENTS = new Set<LiveComponent>([
  'agent-runtime',
  'ai-gateway',
  'local-llm',
  'mcp-telemetry',
]);

const VALID_STATUSES = new Set<LiveLogStatus>([
  'OK',
  'WARN',
  'FAILOVER',
  'BLOCKED',
  'ERROR',
]);

/**
 * Safely parses newline-delimited JSONL log text emitted by Docker services
 * (or the local Express pipeline). Skips empty or corrupted lines cleanly.
 */
export function parseJsonlLogStream(rawText: string, startSeq = 1): LiveLogEvent[] {
  if (!rawText || typeof rawText !== 'string') return [];
  const lines = rawText.split(/\r?\n/);
  const events: LiveLogEvent[] = [];
  let nextSeq = startSeq;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') continue;

      const rawComponent = String(parsed.component ?? 'agent-runtime') as LiveComponent;
      const component: LiveComponent = VALID_COMPONENTS.has(rawComponent)
        ? rawComponent
        : 'agent-runtime';

      const rawStatus = String(parsed.status ?? 'OK').toUpperCase() as LiveLogStatus;
      const status: LiveLogStatus = VALID_STATUSES.has(rawStatus) ? rawStatus : 'OK';

      const seq =
        typeof parsed.seq === 'number' && Number.isFinite(parsed.seq) && parsed.seq > 0
          ? Math.floor(parsed.seq)
          : nextSeq;
      nextSeq = Math.max(nextSeq + 1, seq + 1);

      const attributes: Record<string, string | number | boolean> = {};
      if (parsed.attributes && typeof parsed.attributes === 'object') {
        for (const [k, v] of Object.entries(parsed.attributes as Record<string, unknown>)) {
          if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
            attributes[k.slice(0, 64)] = typeof v === 'string' ? v.slice(0, 200) : v;
          }
        }
      }

      events.push({
        seq,
        timestamp:
          typeof parsed.timestamp === 'string' && parsed.timestamp.length > 0
            ? parsed.timestamp.slice(0, 40)
            : new Date().toISOString(),
        traceId: String(parsed.traceId ?? 'trace-unknown').slice(0, 64),
        component,
        spanName: String(parsed.spanName ?? 'event').slice(0, 96),
        status,
        httpCode:
          typeof parsed.httpCode === 'number' && Number.isFinite(parsed.httpCode)
            ? Math.floor(parsed.httpCode)
            : 200,
        latencyMs:
          typeof parsed.latencyMs === 'number' && Number.isFinite(parsed.latencyMs)
            ? Math.max(0, Math.round(parsed.latencyMs))
            : 0,
        promptTokens:
          typeof parsed.promptTokens === 'number' && Number.isFinite(parsed.promptTokens)
            ? Math.max(0, Math.floor(parsed.promptTokens))
            : 0,
        completionTokens:
          typeof parsed.completionTokens === 'number' && Number.isFinite(parsed.completionTokens)
            ? Math.max(0, Math.floor(parsed.completionTokens))
            : 0,
        localModel: String(parsed.localModel ?? 'ollama/llama3.2:3b').slice(0, 64),
        message: String(parsed.message ?? '').slice(0, 320),
        attributes,
      });
    } catch {
      // Ignore partial/in-progress trailing JSONL lines while a writer is flushing
      continue;
    }
  }

  return events;
}

export interface AggregatedLiveTrace {
  traceId: string;
  startedAt: string;
  events: LiveLogEvent[];
  totalLatencyMs: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  localActualCostUsd: number;
  shadowCloudCostUsd: number;
  projected10kRunsUsd: number;
  verdict: 'NOMINAL' | 'FAILOVER_RECOVERED' | 'GUARDED_ABSTENTION' | 'SILENT_FABRICATION' | 'ERROR';
  localModel: string;
}

export function aggregateLiveTraces(
  events: LiveLogEvent[],
  pricingTierId: ShadowPricingTierId
): AggregatedLiveTrace[] {
  const byTrace = new Map<string, LiveLogEvent[]>();
  for (const ev of events) {
    const bucket = byTrace.get(ev.traceId) ?? [];
    bucket.push(ev);
    byTrace.set(ev.traceId, bucket);
  }

  const traces: AggregatedLiveTrace[] = [];
  for (const [traceId, list] of byTrace.entries()) {
    const sorted = [...list].sort((a, b) => a.seq - b.seq);
    let totalLatencyMs = 0;
    let totalPromptTokens = 0;
    let totalCompletionTokens = 0;
    let hasSilentFab = false;
    let hasBlocked = false;
    let hasFailover = false;
    let hasError = false;
    let localModel = 'ollama/llama3.2:3b';

    for (const ev of sorted) {
      totalLatencyMs += ev.latencyMs;
      totalPromptTokens += ev.promptTokens;
      totalCompletionTokens += ev.completionTokens;
      if (ev.localModel) localModel = ev.localModel;
      if (ev.attributes?.['eval.silent_fabrication'] === true) hasSilentFab = true;
      if (ev.status === 'BLOCKED') hasBlocked = true;
      if (ev.status === 'FAILOVER') hasFailover = true;
      if (ev.status === 'ERROR') hasError = true;
    }

    let verdict: AggregatedLiveTrace['verdict'] = 'NOMINAL';
    if (hasSilentFab) verdict = 'SILENT_FABRICATION';
    else if (hasBlocked) verdict = 'GUARDED_ABSTENTION';
    else if (hasFailover) verdict = 'FAILOVER_RECOVERED';
    else if (hasError) verdict = 'ERROR';

    const shadowCloudCostUsd = computeShadowCostUsd(
      totalPromptTokens,
      totalCompletionTokens,
      pricingTierId
    );

    traces.push({
      traceId,
      startedAt: sorted[0]?.timestamp ?? '',
      events: sorted,
      totalLatencyMs,
      totalPromptTokens,
      totalCompletionTokens,
      localActualCostUsd: 0,
      shadowCloudCostUsd,
      projected10kRunsUsd: Number((shadowCloudCostUsd * 10_000).toFixed(2)),
      verdict,
      localModel,
    });
  }

  // Newest trace first
  return traces.reverse();
}
