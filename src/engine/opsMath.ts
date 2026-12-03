export interface ReliabilityPoint {
  k: number;
  passAtK: number;
  passPowK: number;
}

export interface ReliabilityResult {
  p: number;
  k: number;
  passAtK: number;
  passPowK: number;
  curve: ReliabilityPoint[];
}

export function calculateReliability(perTrialAccuracy: number, trials: number): ReliabilityResult {
  const p = Math.max(0, Math.min(1, perTrialAccuracy));
  const k = Math.max(1, Math.min(20, Math.round(trials)));

  const passAtK = 1 - Math.pow(1 - p, k);
  const passPowK = Math.pow(p, k);

  const curve: ReliabilityPoint[] = [];
  for (let i = 1; i <= Math.max(10, k); i++) {
    curve.push({
      k: i,
      passAtK: 1 - Math.pow(1 - p, i),
      passPowK: Math.pow(p, i),
    });
  }

  return { p, k, passAtK, passPowK, curve };
}

export interface CapacityInput {
  rpmLimit: number;
  tpmLimit: number;
  avgInputTokens: number;
  maxTokensReserve: number;
  actualOutputTokens: number;
}

export interface CapacityResult {
  reservedTokensPerReq: number;
  actualTokensPerReq: number;
  tpmBoundRpm: number;
  effectiveRpm: number;
  baseline4096Rpm: number;
  capacityGainPct: number;
  bindingLimit: 'TPM' | 'RPM';
  apparentTpmUtilizationPct: number;
  reservedTpmUtilizationPct: number;
}

export function calculateCapacity(input: CapacityInput): CapacityResult {
  const rpmLimit = Math.max(1, input.rpmLimit);
  const tpmLimit = Math.max(1000, input.tpmLimit);
  const avgInputTokens = Math.max(100, input.avgInputTokens);
  const maxTokensReserve = Math.max(64, input.maxTokensReserve);
  const actualOutputTokens = Math.max(32, Math.min(maxTokensReserve, input.actualOutputTokens));

  const reservedTokensPerReq = avgInputTokens + maxTokensReserve;
  const actualTokensPerReq = avgInputTokens + actualOutputTokens;

  const tpmBoundRpm = Math.floor(tpmLimit / reservedTokensPerReq);
  const effectiveRpm = Math.min(rpmLimit, tpmBoundRpm);
  const bindingLimit: 'TPM' | 'RPM' = tpmBoundRpm < rpmLimit ? 'TPM' : 'RPM';

  const baselineReserved = avgInputTokens + 4096;
  const baseline4096Rpm = Math.min(rpmLimit, Math.floor(tpmLimit / baselineReserved));
  const capacityGainPct =
    baseline4096Rpm > 0 ? ((effectiveRpm - baseline4096Rpm) / baseline4096Rpm) * 100 : 0;

  const apparentTpmUtilizationPct = Math.min(
    100,
    ((effectiveRpm * actualTokensPerReq) / tpmLimit) * 100
  );
  const reservedTpmUtilizationPct = Math.min(
    100,
    ((effectiveRpm * reservedTokensPerReq) / tpmLimit) * 100
  );

  return {
    reservedTokensPerReq,
    actualTokensPerReq,
    tpmBoundRpm,
    effectiveRpm,
    baseline4096Rpm,
    capacityGainPct,
    bindingLimit,
    apparentTpmUtilizationPct,
    reservedTpmUtilizationPct,
  };
}

export interface LoopEconomicsInput {
  steps: number;
  baseSystemTokens: number;
  appendedPerStep: number;
  outputPerStep: number;
  prefixCacheEnabled: boolean;
  cacheBrokenAtStep: number | null; // null means cache stays warm; e.g. 10 means tool order mutated at step 10
  uncachedInputPer1M?: number;
  cachedInputPer1M?: number;
  outputPer1M?: number;
}

export interface LoopStepDatum {
  step: number;
  freshInputTokens: number;
  cachedInputTokens: number;
  totalInputTokens: number;
  outputTokens: number;
  cacheInvalidated: boolean;
}

export interface LoopEconomicsResult {
  totalInputTokens: number;
  totalCachedInputTokens: number;
  totalFreshInputTokens: number;
  totalOutputTokens: number;
  inputToOutputRatio: number;
  uncachedCostPer10kRuns: number;
  effectiveCostPer10kRuns: number;
  savingsPct: number;
  stepsData: LoopStepDatum[];
}

export function calculateLoopTokenEconomics(input: LoopEconomicsInput): LoopEconomicsResult {
  const steps = Math.max(1, Math.min(30, Math.round(input.steps)));
  const base = Math.max(500, input.baseSystemTokens);
  const appended = Math.max(100, input.appendedPerStep);
  const outStep = Math.max(50, input.outputPerStep);

  const uncachedRate = input.uncachedInputPer1M ?? 3.0;
  const cachedRate = input.cachedInputPer1M ?? 0.3;
  const outputRate = input.outputPer1M ?? 15.0;

  const stepsData: LoopStepDatum[] = [];
  let totalInputTokens = 0;
  let totalCachedInputTokens = 0;
  let totalFreshInputTokens = 0;
  let totalOutputTokens = 0;

  for (let s = 1; s <= steps; s++) {
    const contextAtStep = base + (s - 1) * appended;
    const isBrokenHere = input.cacheBrokenAtStep !== null && s === input.cacheBrokenAtStep;
    let cachedTokens = 0;
    let freshTokens = contextAtStep;

    if (input.prefixCacheEnabled && s > 1 && !isBrokenHere) {
      // Previous step's context is prefix-cached; only the newly appended slice is fresh
      cachedTokens = base + (s - 2) * appended;
      freshTokens = appended;
    }

    totalInputTokens += contextAtStep;
    totalCachedInputTokens += cachedTokens;
    totalFreshInputTokens += freshTokens;
    totalOutputTokens += outStep;

    stepsData.push({
      step: s,
      freshInputTokens: freshTokens,
      cachedInputTokens: cachedTokens,
      totalInputTokens: contextAtStep,
      outputTokens: outStep,
      cacheInvalidated: isBrokenHere,
    });
  }

  const perRunUncachedCost =
    (totalInputTokens / 1_000_000) * uncachedRate + (totalOutputTokens / 1_000_000) * outputRate;
  const perRunEffectiveCost =
    (totalFreshInputTokens / 1_000_000) * uncachedRate +
    (totalCachedInputTokens / 1_000_000) * cachedRate +
    (totalOutputTokens / 1_000_000) * outputRate;

  const uncachedCostPer10kRuns = perRunUncachedCost * 10_000;
  const effectiveCostPer10kRuns = perRunEffectiveCost * 10_000;
  const savingsPct =
    uncachedCostPer10kRuns > 0
      ? ((uncachedCostPer10kRuns - effectiveCostPer10kRuns) / uncachedCostPer10kRuns) * 100
      : 0;

  return {
    totalInputTokens,
    totalCachedInputTokens,
    totalFreshInputTokens,
    totalOutputTokens,
    inputToOutputRatio: totalOutputTokens > 0 ? totalInputTokens / totalOutputTokens : 0,
    uncachedCostPer10kRuns,
    effectiveCostPer10kRuns,
    savingsPct,
    stepsData,
  };
}

export type FaultMode =
  | 'none'
  | 'rate_limit_429'
  | 'outage_503'
  | 'client_400'
  | 'schema_drift'
  | 'infinite_loop';

export interface GatewayHardeningConfig {
  crossProviderFailover: boolean;
  disableSdkRetries: boolean; // max_retries=0 on SDK + gateway Retry-After backoff
  strictSchemaGuard: boolean;
  preCallBudgetBreaker: boolean; // external token cap + stuck-loop detector
  tieredModelRouting: boolean; // fast model for triage/classification, frontier for synthesis
}

export interface OTelSpan {
  id: string;
  parentId: string | null;
  operation: 'invoke_agent' | 'chat' | 'execute_tool' | 'gateway.guard';
  name: string;
  provider: string;
  modelOrTool: string;
  startMs: number;
  durationMs: number;
  status: 'ok' | 'degraded' | 'error' | 'blocked';
  httpCode?: number;
  inputTokens?: number;
  outputTokens?: number;
  costUsd: number;
  attributes: Record<string, string | number | boolean>;
  note: string;
}

export interface GatewayTraceResult {
  traceId: string;
  outcome: 'SUCCESS' | 'RECOVERED_FAILOVER' | 'SAFE_ABSTENTION' | 'HARD_FAILURE' | 'SILENT_FABRICATION' | 'BUDGET_BREACHED';
  headline: string;
  summary: string;
  totalDurationMs: number;
  totalTokens: number;
  totalCostUsd: number;
  silentFabricationDetected: boolean;
  spans: OTelSpan[];
}

export function simulateGatewayTrace(
  fault: FaultMode,
  hardening: GatewayHardeningConfig
): GatewayTraceResult {
  const traceId = `otel-${fault.slice(0, 4)}-${hardening.crossProviderFailover ? 'h1' : 'h0'}${hardening.strictSchemaGuard ? 's1' : 's0'}${hardening.preCallBudgetBreaker ? 'b1' : 'b0'}`;
  const classifierModel = hardening.tieredModelRouting ? 'gpt-5-mini (Tier 1 Fast)' : 'claude-opus-4 (Frontier)';
  const classifierCost = hardening.tieredModelRouting ? 0.0004 : 0.0095;
  const classifierLatency = hardening.tieredModelRouting ? 185 : 640;

  const spans: OTelSpan[] = [];

  if (fault === 'none') {
    const t1 = classifierLatency;
    const t2 = t1 + 260;
    const t3 = t2 + 780;
    spans.push(
      {
        id: 'sp-root',
        parentId: null,
        operation: 'invoke_agent',
        name: 'invoke_agent incident_triage_agent',
        provider: 'agent-runtime',
        modelOrTool: 'incident-triage-v2.4',
        startMs: 0,
        durationMs: t3,
        status: 'ok',
        costUsd: classifierCost + 0.0142,
        attributes: {
          'gen_ai.agent.name': 'incident_triage_agent',
          'gen_ai.conversation.id': 'inc-4821',
          'gateway.route_policy': hardening.tieredModelRouting ? 'tiered-cost-opt' : 'single-frontier',
        },
        note: 'Root agent execution span completed cleanly.',
      },
      {
        id: 'sp-cls',
        parentId: 'sp-root',
        operation: 'chat',
        name: 'chat triage_classifier',
        provider: 'primary-us-east',
        modelOrTool: classifierModel,
        startMs: 12,
        durationMs: classifierLatency,
        status: 'ok',
        httpCode: 200,
        inputTokens: 1120,
        outputTokens: 94,
        costUsd: classifierCost,
        attributes: {
          'gen_ai.request.model': classifierModel,
          'gen_ai.usage.input_tokens': 1120,
          'gen_ai.usage.output_tokens': 94,
          'gateway.cache_hit': true,
        },
        note: hardening.tieredModelRouting
          ? 'Routed classification to fast tier model (95% cheaper than frontier).'
          : 'Used frontier model for simple classification (higher cost & TTFT).',
      },
      {
        id: 'sp-tool',
        parentId: 'sp-root',
        operation: 'execute_tool',
        name: 'execute_tool query_telemetry_store',
        provider: 'mcp-streamable-http',
        modelOrTool: 'query_telemetry_store',
        startMs: t1 + 15,
        durationMs: 245,
        status: 'ok',
        httpCode: 200,
        costUsd: 0,
        attributes: {
          'gen_ai.tool.name': 'query_telemetry_store',
          'db.rows_returned': 42,
          'schema.contract_valid': true,
        },
        note: 'Returned 42 failover & latency telemetry rows matching strict JSON schema.',
      },
      {
        id: 'sp-syn',
        parentId: 'sp-root',
        operation: 'chat',
        name: 'chat root_cause_synthesis',
        provider: 'primary-us-east',
        modelOrTool: 'claude-sonnet-4.5 (Tier 2)',
        startMs: t2 + 10,
        durationMs: 770,
        status: 'ok',
        httpCode: 200,
        inputTokens: 3420,
        outputTokens: 380,
        costUsd: 0.0142,
        attributes: {
          'gen_ai.request.model': 'claude-sonnet-4.5',
          'gen_ai.usage.input_tokens': 3420,
          'gen_ai.usage.output_tokens': 380,
          'gateway.prefix_cache_read': 2100,
        },
        note: 'Synthesized grounded RCA report with query citations.',
      }
    );

    return {
      traceId,
      outcome: 'SUCCESS',
      headline: 'Nominal Execution — Tiered Routing & Grounded Synthesis',
      summary: hardening.tieredModelRouting
        ? 'Fast tier handled triage classification, MCP telemetry query validated cleanly, and frontier model synthesized the root cause with prefix cache reuse.'
        : 'Execution succeeded, but sending simple triage classification to a frontier model added unnecessary cost and latency. Enable Tiered Model Routing to optimize.',
      totalDurationMs: t3,
      totalTokens: 1120 + 94 + 3420 + 380,
      totalCostUsd: classifierCost + 0.0142,
      silentFabricationDetected: false,
      spans,
    };
  }

  if (fault === 'rate_limit_429') {
    if (!hardening.disableSdkRetries && !hardening.crossProviderFailover) {
      spans.push(
        {
          id: 'sp-root',
          parentId: null,
          operation: 'invoke_agent',
          name: 'invoke_agent incident_triage_agent',
          provider: 'agent-runtime',
          modelOrTool: 'incident-triage-v2.4',
          startMs: 0,
          durationMs: 6420,
          status: 'error',
          costUsd: classifierCost,
          attributes: { 'error.type': 'RetryStormTimeout', 'sdk.max_retries': 3 },
          note: 'Request timed out after SDK + app retry loop multiplied 429 attempts.',
        },
        {
          id: 'sp-cls',
          parentId: 'sp-root',
          operation: 'chat',
          name: 'chat triage_classifier',
          provider: 'primary-us-east',
          modelOrTool: classifierModel,
          startMs: 10,
          durationMs: classifierLatency,
          status: 'ok',
          httpCode: 200,
          inputTokens: 1120,
          outputTokens: 94,
          costUsd: classifierCost,
          attributes: { 'gen_ai.request.model': classifierModel },
          note: 'Initial classification succeeded.',
        },
        {
          id: 'sp-429-1',
          parentId: 'sp-root',
          operation: 'chat',
          name: 'chat root_cause_synthesis (SDK retry storm x6)',
          provider: 'primary-us-east',
          modelOrTool: 'claude-sonnet-4.5',
          startMs: classifierLatency + 40,
          durationMs: 6150,
          status: 'error',
          httpCode: 429,
          costUsd: 0,
          attributes: {
            'http.status_code': 429,
            'http.retry_after_sec': 2,
            'sdk.hidden_retries': 6,
          },
          note: 'SDK default retries multiplied inside app retry loop, hammering primary provider and tripping hard SLA timeout.',
        }
      );

      return {
        traceId,
        outcome: 'HARD_FAILURE',
        headline: 'HTTP 429 Retry Storm — Hard Timeout Failure',
        summary:
          'Primary provider returned 429 Too Many Requests with Retry-After: 2s. Because SDK retries were left enabled and cross-provider failover was off, nested retries amplified load and breached the latency SLA.',
        totalDurationMs: 6420,
        totalTokens: 1214,
        totalCostUsd: classifierCost,
        silentFabricationDetected: false,
        spans,
      };
    }

    const rescuedViaFailover = hardening.crossProviderFailover;
    const totalMs = rescuedViaFailover ? classifierLatency + 140 + 820 : classifierLatency + 2050 + 790;
    spans.push(
      {
        id: 'sp-root',
        parentId: null,
        operation: 'invoke_agent',
        name: 'invoke_agent incident_triage_agent',
        provider: 'agent-runtime',
        modelOrTool: 'incident-triage-v2.4',
        startMs: 0,
        durationMs: totalMs,
        status: 'degraded',
        costUsd: classifierCost + 0.0148,
        attributes: {
          'gateway.failover_triggered': rescuedViaFailover,
          'sdk.max_retries': hardening.disableSdkRetries ? 0 : 2,
        },
        note: rescuedViaFailover
          ? 'Gateway circuit-breaker routed around 429 to secondary provider.'
          : 'Gateway honored Retry-After: 2s with jitter and succeeded on clean retry.',
      },
      {
        id: 'sp-cls',
        parentId: 'sp-root',
        operation: 'chat',
        name: 'chat triage_classifier',
        provider: 'primary-us-east',
        modelOrTool: classifierModel,
        startMs: 10,
        durationMs: classifierLatency,
        status: 'ok',
        httpCode: 200,
        inputTokens: 1120,
        outputTokens: 94,
        costUsd: classifierCost,
        attributes: { 'gen_ai.request.model': classifierModel },
        note: 'Classification completed.',
      },
      {
        id: 'sp-429',
        parentId: 'sp-root',
        operation: 'chat',
        name: 'chat root_cause_synthesis (primary attempt)',
        provider: 'primary-us-east',
        modelOrTool: 'claude-sonnet-4.5',
        startMs: classifierLatency + 15,
        durationMs: 110,
        status: 'error',
        httpCode: 429,
        costUsd: 0,
        attributes: { 'http.status_code': 429, 'http.retry_after_sec': 2, 'sdk.max_retries': 0 },
        note: 'Primary provider returned 429. SDK max_retries=0 prevented silent retry multiplication.',
      },
      {
        id: 'sp-rec',
        parentId: 'sp-root',
        operation: 'chat',
        name: rescuedViaFailover
          ? 'chat root_cause_synthesis (failover provider)'
          : 'chat root_cause_synthesis (Retry-After backoff)',
        provider: rescuedViaFailover ? 'backup-eu-west (Gemini 2.5 Pro)' : 'primary-us-east',
        modelOrTool: rescuedViaFailover ? 'gemini-2.5-pro (Fallback)' : 'claude-sonnet-4.5',
        startMs: rescuedViaFailover ? classifierLatency + 140 : classifierLatency + 2050,
        durationMs: rescuedViaFailover ? 820 : 790,
        status: 'ok',
        httpCode: 200,
        inputTokens: 3420,
        outputTokens: 375,
        costUsd: 0.0148,
        attributes: {
          'gateway.rescued': true,
          'gen_ai.usage.input_tokens': 3420,
          'gen_ai.usage.output_tokens': 375,
        },
        note: rescuedViaFailover
          ? 'Cross-provider failover rescued the request immediately without waiting 2s.'
          : 'Waited exact Retry-After (2.0s) + jitter and completed cleanly.',
      }
    );

    return {
      traceId,
      outcome: 'RECOVERED_FAILOVER',
      headline: rescuedViaFailover
        ? '429 Rescued via Gateway Cross-Provider Failover'
        : '429 Recovered via Clean Retry-After Backoff (max_retries=0)',
      summary: rescuedViaFailover
        ? 'AI Gateway intercepted HTTP 429, bypassed the throttled primary endpoint, and completed synthesis on the backup provider with zero user-facing downtime.'
        : 'Setting max_retries=0 on the provider SDK prevented retry multiplication; the gateway respected Retry-After: 2s and succeeded cleanly.',
      totalDurationMs: totalMs,
      totalTokens: 5009,
      totalCostUsd: classifierCost + 0.0148,
      silentFabricationDetected: false,
      spans,
    };
  }

  if (fault === 'outage_503') {
    if (!hardening.crossProviderFailover) {
      spans.push(
        {
          id: 'sp-root',
          parentId: null,
          operation: 'invoke_agent',
          name: 'invoke_agent incident_triage_agent',
          provider: 'agent-runtime',
          modelOrTool: 'incident-triage-v2.4',
          startMs: 0,
          durationMs: 3180,
          status: 'error',
          costUsd: classifierCost,
          attributes: { 'error.type': 'UpstreamServiceUnavailable' },
          note: 'Agent failed with HTTP 503 because no fallback provider was configured.',
        },
        {
          id: 'sp-cls',
          parentId: 'sp-root',
          operation: 'chat',
          name: 'chat triage_classifier',
          provider: 'primary-us-east',
          modelOrTool: classifierModel,
          startMs: 10,
          durationMs: classifierLatency,
          status: 'ok',
          httpCode: 200,
          inputTokens: 1120,
          outputTokens: 94,
          costUsd: classifierCost,
          attributes: { 'gen_ai.request.model': classifierModel },
          note: 'Classifier succeeded before regional outage hit.',
        },
        {
          id: 'sp-503',
          parentId: 'sp-root',
          operation: 'chat',
          name: 'chat root_cause_synthesis',
          provider: 'primary-us-east',
          modelOrTool: 'claude-sonnet-4.5',
          startMs: classifierLatency + 20,
          durationMs: 2940,
          status: 'error',
          httpCode: 503,
          costUsd: 0,
          attributes: { 'http.status_code': 503, 'circuit_breaker.state': 'none' },
          note: 'Regional 503 outage caused immediate user-facing failure.',
        }
      );

      return {
        traceId,
        outcome: 'HARD_FAILURE',
        headline: 'HTTP 503 Regional Outage — Unprotected Single Provider',
        summary:
          'Primary provider returned HTTP 503. Without an AI Gateway circuit breaker and secondary provider route, 100% of incident triage requests fail during regional degradation.',
        totalDurationMs: 3180,
        totalTokens: 1214,
        totalCostUsd: classifierCost,
        silentFabricationDetected: false,
        spans,
      };
    }

    const totalMs = classifierLatency + 340 + 810;
    spans.push(
      {
        id: 'sp-root',
        parentId: null,
        operation: 'invoke_agent',
        name: 'invoke_agent incident_triage_agent',
        provider: 'agent-runtime',
        modelOrTool: 'incident-triage-v2.4',
        startMs: 0,
        durationMs: totalMs,
        status: 'degraded',
        costUsd: classifierCost + 0.0139,
        attributes: { 'gateway.circuit_breaker': 'half-open', 'gateway.fallback_used': true },
        note: 'Circuit breaker tripped on 503 and routed seamlessly to secondary region/provider.',
      },
      {
        id: 'sp-cls',
        parentId: 'sp-root',
        operation: 'chat',
        name: 'chat triage_classifier',
        provider: 'primary-us-east',
        modelOrTool: classifierModel,
        startMs: 10,
        durationMs: classifierLatency,
        status: 'ok',
        httpCode: 200,
        inputTokens: 1120,
        outputTokens: 94,
        costUsd: classifierCost,
        attributes: { 'gen_ai.request.model': classifierModel },
        note: 'Classification succeeded.',
      },
      {
        id: 'sp-503',
        parentId: 'sp-root',
        operation: 'chat',
        name: 'chat root_cause_synthesis (primary 503)',
        provider: 'primary-us-east',
        modelOrTool: 'claude-sonnet-4.5',
        startMs: classifierLatency + 20,
        durationMs: 300,
        status: 'error',
        httpCode: 503,
        costUsd: 0,
        attributes: { 'http.status_code': 503, 'circuit_breaker.tripped': true },
        note: 'Gateway detected 503 within 300ms and tripped circuit breaker.',
      },
      {
        id: 'sp-fb',
        parentId: 'sp-root',
        operation: 'chat',
        name: 'chat root_cause_synthesis (secondary provider)',
        provider: 'backup-eu-west (OpenAI GPT-5.2)',
        modelOrTool: 'gpt-5.2 (Fallback)',
        startMs: classifierLatency + 340,
        durationMs: 810,
        status: 'ok',
        httpCode: 200,
        inputTokens: 3420,
        outputTokens: 360,
        costUsd: 0.0139,
        attributes: { 'gateway.failover_latency_ms': 20, 'gen_ai.usage.input_tokens': 3420 },
        note: 'Secondary provider synthesized identical structured report with full OTel continuity.',
      }
    );

    return {
      traceId,
      outcome: 'RECOVERED_FAILOVER',
      headline: '503 Outage Rescued via Gateway Circuit Breaker',
      summary:
        'Gateway tripped the circuit breaker on primary 503 and failed over to secondary provider in 20ms, maintaining SLA continuity.',
      totalDurationMs: totalMs,
      totalTokens: 4994,
      totalCostUsd: classifierCost + 0.0139,
      silentFabricationDetected: false,
      spans,
    };
  }

  if (fault === 'client_400') {
    const didWrongFailover = hardening.crossProviderFailover && !hardening.strictSchemaGuard;
    spans.push(
      {
        id: 'sp-root',
        parentId: null,
        operation: 'invoke_agent',
        name: 'invoke_agent incident_triage_agent',
        provider: 'agent-runtime',
        modelOrTool: 'incident-triage-v2.4',
        startMs: 0,
        durationMs: didWrongFailover ? 480 : 120,
        status: 'blocked',
        costUsd: 0,
        attributes: {
          'http.status_code': 400,
          'gateway.failover_suppressed': !didWrongFailover,
        },
        note: 'HTTP 400 is a deterministic client contract bug — gateway MUST NOT fail over.',
      },
      {
        id: 'sp-400',
        parentId: 'sp-root',
        operation: 'gateway.guard',
        name: 'gateway.guard validate_request_payload',
        provider: 'ai-gateway',
        modelOrTool: 'request-contract-v2',
        startMs: 10,
        durationMs: 95,
        status: 'blocked',
        httpCode: 400,
        costUsd: 0,
        attributes: {
          'http.status_code': 400,
          'error.reason': 'invalid_tool_parameter_type',
          'gateway.policy': 'never_failover_on_4xx',
        },
        note: 'Fail-fast on 400 Bad Request. Failing over a bad payload wastes secondary TPM quota and hides schema bugs.',
      }
    );

    return {
      traceId,
      outcome: 'SAFE_ABSTENTION',
      headline: 'HTTP 400 Fail-Fast — Never Fail Over on Client Errors',
      summary:
        'A malformed tool schema triggered HTTP 400. Production AI gateways explicitly distinguish transient 429/5xx faults (fail over) from deterministic 400 client bugs (fail fast and alert).',
      totalDurationMs: didWrongFailover ? 480 : 120,
      totalTokens: 0,
      totalCostUsd: 0,
      silentFabricationDetected: false,
      spans,
    };
  }

  if (fault === 'schema_drift') {
    if (!hardening.strictSchemaGuard) {
      const totalMs = classifierLatency + 230 + 740;
      spans.push(
        {
          id: 'sp-root',
          parentId: null,
          operation: 'invoke_agent',
          name: 'invoke_agent incident_triage_agent',
          provider: 'agent-runtime',
          modelOrTool: 'incident-triage-v2.4',
          startMs: 0,
          durationMs: totalMs,
          status: 'ok',
          httpCode: 200,
          costUsd: classifierCost + 0.0136,
          attributes: {
            'http.status_code': 200,
            'eval.silent_fabrication': true,
            'schema.missing_field': 'node_status',
          },
          note: 'DANGER: Every HTTP span returned 200 OK, yet the agent hallucinated a root cause from missing fields!',
        },
        {
          id: 'sp-cls',
          parentId: 'sp-root',
          operation: 'chat',
          name: 'chat triage_classifier',
          provider: 'primary-us-east',
          modelOrTool: classifierModel,
          startMs: 10,
          durationMs: classifierLatency,
          status: 'ok',
          httpCode: 200,
          inputTokens: 1120,
          outputTokens: 94,
          costUsd: classifierCost,
          attributes: { 'gen_ai.request.model': classifierModel },
          note: 'Classification succeeded.',
        },
        {
          id: 'sp-tool',
          parentId: 'sp-root',
          operation: 'execute_tool',
          name: 'execute_tool query_telemetry_store (drifted payload)',
          provider: 'mcp-streamable-http',
          modelOrTool: 'query_telemetry_store',
          startMs: classifierLatency + 15,
          durationMs: 215,
          status: 'ok',
          httpCode: 200,
          costUsd: 0,
          attributes: {
            'http.status_code': 200,
            'payload.field_renamed': 'node_status -> replica_state',
            'schema.validated': false,
          },
          note: 'Tool returned HTTP 200 OK with renamed JSON key; unvalidated agent treated node_status as empty.',
        },
        {
          id: 'sp-syn',
          parentId: 'sp-root',
          operation: 'chat',
          name: 'chat root_cause_synthesis (FABRICATED)',
          provider: 'primary-us-east',
          modelOrTool: 'claude-sonnet-4.5',
          startMs: classifierLatency + 240,
          durationMs: 740,
          status: 'ok',
          httpCode: 200,
          inputTokens: 3180,
          outputTokens: 340,
          costUsd: 0.0136,
          attributes: {
            'gen_ai.request.model': 'claude-sonnet-4.5',
            'eval.groundedness_score': 1.2,
          },
          note: 'Model produced a fluent, polite diagnosis ("All replicas healthy — transient network blip") despite missing schema fields.',
        }
      );

      return {
        traceId,
        outcome: 'SILENT_FABRICATION',
        headline: 'Silent Fabrication Detected — HTTP 200 OK Lies',
        summary:
          'Upstream telemetry renamed node_status to replica_state. Every OTel span looks green (HTTP 200 OK), yet the unguarded agent fabricated a confident, wrong RCA. Enable Strict Schema Guard to catch drift before synthesis.',
        totalDurationMs: totalMs,
        totalTokens: 4734,
        totalCostUsd: classifierCost + 0.0136,
        silentFabricationDetected: true,
        spans,
      };
    }

    const totalMs = classifierLatency + 240 + 45;
    spans.push(
      {
        id: 'sp-root',
        parentId: null,
        operation: 'invoke_agent',
        name: 'invoke_agent incident_triage_agent',
        provider: 'agent-runtime',
        modelOrTool: 'incident-triage-v2.4',
        startMs: 0,
        durationMs: totalMs,
        status: 'blocked',
        costUsd: classifierCost,
        attributes: {
          'schema.guard_blocked': true,
          'eval.silent_fabrication': false,
          'agent.disposition': 'safe_abstention_with_alert',
        },
        note: 'Strict Pydantic/JSON-Schema boundary halted synthesis and emitted schema drift alert.',
      },
      {
        id: 'sp-cls',
        parentId: 'sp-root',
        operation: 'chat',
        name: 'chat triage_classifier',
        provider: 'primary-us-east',
        modelOrTool: classifierModel,
        startMs: 10,
        durationMs: classifierLatency,
        status: 'ok',
        httpCode: 200,
        inputTokens: 1120,
        outputTokens: 94,
        costUsd: classifierCost,
        attributes: { 'gen_ai.request.model': classifierModel },
        note: 'Classification succeeded.',
      },
      {
        id: 'sp-tool',
        parentId: 'sp-root',
        operation: 'execute_tool',
        name: 'execute_tool query_telemetry_store',
        provider: 'mcp-streamable-http',
        modelOrTool: 'query_telemetry_store',
        startMs: classifierLatency + 15,
        durationMs: 210,
        status: 'degraded',
        httpCode: 200,
        costUsd: 0,
        attributes: { 'schema.expected': 'node_status', 'schema.received': 'replica_state' },
        note: 'Tool returned HTTP 200 with unexpected schema key.',
      },
      {
        id: 'sp-guard',
        parentId: 'sp-root',
        operation: 'gateway.guard',
        name: 'gateway.guard tool_output_schema_check',
        provider: 'agent-harness',
        modelOrTool: 'strict-schema-validator',
        startMs: classifierLatency + 230,
        durationMs: 40,
        status: 'blocked',
        costUsd: 0,
        attributes: { 'validation.passed': false, 'action': 'abstain_and_escalate' },
        note: 'Blocked synthesis before LLM could fabricate; escalated telemetry schema drift to on-call.',
      }
    );

    return {
      traceId,
      outcome: 'SAFE_ABSTENTION',
      headline: 'Schema Drift Caught — 0% Silent Fabrications',
      summary:
        'The harness schema contract detected the missing node_status field before final synthesis, abstaining safely instead of hallucinating a root cause and paging the telemetry schema owner.',
      totalDurationMs: totalMs,
      totalTokens: 1214,
      totalCostUsd: classifierCost,
      silentFabricationDetected: false,
      spans,
    };
  }

  // fault === 'infinite_loop'
  if (!hardening.preCallBudgetBreaker) {
    const loopEcon = calculateLoopTokenEconomics({
      steps: 18,
      baseSystemTokens: 4000,
      appendedPerStep: 900,
      outputPerStep: 250,
      prefixCacheEnabled: false,
      cacheBrokenAtStep: null,
    });
    const runCost = loopEcon.effectiveCostPer10kRuns / 10_000;
    spans.push(
      {
        id: 'sp-root',
        parentId: null,
        operation: 'invoke_agent',
        name: 'invoke_agent incident_triage_agent (RUNAWAY LOOP)',
        provider: 'agent-runtime',
        modelOrTool: 'incident-triage-v2.4',
        startMs: 0,
        durationMs: 14800,
        status: 'error',
        costUsd: runCost,
        attributes: {
          'loop.steps_executed': 18,
          'loop.stuck_detected': false,
          'budget.enforcer': 'prompt_only_ignored',
        },
        note: 'Agent ignored prompt-level step instructions and repeated the identical failing tool call 18 times.',
      },
      {
        id: 'sp-l1',
        parentId: 'sp-root',
        operation: 'execute_tool',
        name: 'execute_tool query_telemetry_store (attempts 1..6)',
        provider: 'mcp-streamable-http',
        modelOrTool: 'query_telemetry_store',
        startMs: 120,
        durationMs: 4200,
        status: 'error',
        httpCode: 504,
        inputTokens: 42000,
        outputTokens: 1500,
        costUsd: runCost * 0.25,
        attributes: { 'tool.identical_args_count': 6 },
        note: 'Identical normalized tool args repeated with unchanged timeout observation.',
      },
      {
        id: 'sp-l2',
        parentId: 'sp-root',
        operation: 'chat',
        name: 'chat reasoning_retry (attempts 7..18 quadratic context)',
        provider: 'primary-us-east',
        modelOrTool: 'claude-sonnet-4.5',
        startMs: 4400,
        durationMs: 10300,
        status: 'error',
        inputTokens: loopEcon.totalInputTokens - 42000,
        outputTokens: loopEcon.totalOutputTokens - 1500,
        costUsd: runCost * 0.75,
        attributes: {
          'gen_ai.usage.input_tokens': loopEcon.totalInputTokens,
          'budget.ceiling_breached': true,
        },
        note: 'Quadratic history growth burned 209k+ tokens before hitting hard worker timeout.',
      }
    );

    return {
      traceId,
      outcome: 'BUDGET_BREACHED',
      headline: 'Runaway Retry Loop — Quadratic Token & Spend Blowout',
      summary:
        'Without an external pre-call budget breaker and stuck-loop detector, the agent repeated the same failing call 18 times, burning 209k+ input tokens in one session (the exact mechanism behind $47k overnight billing incidents).',
      totalDurationMs: 14800,
      totalTokens: loopEcon.totalInputTokens + loopEcon.totalOutputTokens,
      totalCostUsd: runCost,
      silentFabricationDetected: false,
      spans,
    };
  }

  // Hardened infinite_loop
  spans.push(
    {
      id: 'sp-root',
      parentId: null,
      operation: 'invoke_agent',
      name: 'invoke_agent incident_triage_agent',
      provider: 'agent-runtime',
      modelOrTool: 'incident-triage-v2.4',
      startMs: 0,
      durationMs: 1620,
      status: 'blocked',
      costUsd: 0.032,
      attributes: {
        'loop.steps_executed': 3,
        'loop.stuck_detected': true,
        'budget.enforcer': 'external_gateway_proxy',
      },
      note: 'External proxy aborted cleanly after 3 identical tool calls with unchanged observations — BEFORE crossing token ceiling.',
    },
    {
      id: 'sp-t1',
      parentId: 'sp-root',
      operation: 'execute_tool',
      name: 'execute_tool query_telemetry_store (attempts 1..3)',
      provider: 'mcp-streamable-http',
      modelOrTool: 'query_telemetry_store',
      startMs: 90,
      durationMs: 1380,
      status: 'error',
      httpCode: 504,
      inputTokens: 14700,
      outputTokens: 750,
      costUsd: 0.032,
      attributes: { 'tool.identical_args_count': 3, 'stuck_loop.threshold': 3 },
      note: '3 identical normalized calls returned unchanged 504 observation.',
    },
    {
      id: 'sp-brk',
      parentId: 'sp-root',
      operation: 'gateway.guard',
      name: 'gateway.guard pre_call_budget_&_stuck_loop_breaker',
      provider: 'ai-gateway',
      modelOrTool: 'external-circuit-breaker',
      startMs: 1510,
      durationMs: 35,
      status: 'blocked',
      costUsd: 0,
      attributes: {
        'breaker.reason': 'stuck_loop_3x_identical_observation',
        'budget.saved_tokens_est': 194000,
      },
      note: 'External gateway terminated turn 4 before model invocation, saving ~93% of runaway spend.',
    }
  );

  return {
    traceId,
    outcome: 'SAFE_ABSTENTION',
    headline: 'External Circuit Breaker Tripped at Step 3 — Spend Contained',
    summary:
      'The external pre-call gateway proxy detected 3 identical normalized tool calls with unchanged observations and halted turn 4 before hitting the token ceiling—enforced outside the prompt so the model cannot override it.',
    totalDurationMs: 1620,
    totalTokens: 15450,
    totalCostUsd: 0.032,
    silentFabricationDetected: false,
    spans,
  };
}

/**
 * Deterministic ordered-sequence matcher (`>>>` delimiter).
 * Each segment is regex-escaped as literal text and joined with `.*` (case-insensitive).
 */
export function evaluateSequenceAssertion(text: string, expression: string): boolean {
  const parts = expression
    .split('>>>')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.length === 0) return false;
  const escaped = parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(escaped.join('.*'), 'is');
  return regex.test(text);
}

export interface EvalCheckItem {
  id: string;
  tier: 'required' | 'optional';
  evaluator: 'ResponseExists' | 'section_sequence' | 'section_llm_judge';
  section: string;
  label: string;
  expression?: string; // for deterministic >>> check
  judgeScore?: number; // 1-5 scale for LLM judge
  minScore?: number;
  passed: boolean;
  detail: string;
}

export interface QualityGateInput {
  candidateResponse: string;
  judgeScores: {
    rootCauseSemantics: number; // 1-5
    remediationActionability: number; // 1-5
  };
  telemetryOnlyPassRate: number; // 0-100
  ticketContextPassRate: number; // 0-100
  minPassPow5: number; // e.g., 0.80
  observedPerTrialP: number; // e.g., 0.96
}

export interface QualityGateReport {
  gateStatus: 'PASS' | 'BLOCKED';
  requiredPassed: number;
  requiredTotal: number;
  optionalPassed: number;
  optionalTotal: number;
  passPow5: number;
  dualModeDeltaPct: number;
  diagnosticGapAlert: boolean;
  blockReasons: string[];
  checks: EvalCheckItem[];
}

export function evaluateQualityGate(input: QualityGateInput): QualityGateReport {
  const text = input.candidateResponse || '';
  const hasResponse = text.trim().length > 20;

  const seq1 = evaluateSequenceAssertion(text, 'Database Environment >>> prod-orders-db-01 >>> Region: us-east');
  const seq2 = evaluateSequenceAssertion(text, 'Failover Initiated >>> Replica Deactivation >>> New Primary Online');
  const seq3 = evaluateSequenceAssertion(text, 'Evidence Citation >>> QRY-104 >>> Verified by telemetry');
  const optSeq = evaluateSequenceAssertion(text, 'Similar Incidents >>> INC-4102');

  const rcPassed = input.judgeScores.rootCauseSemantics >= 4;
  const remPassed = input.judgeScores.remediationActionability >= 4;

  const checks: EvalCheckItem[] = [
    {
      id: 'R1',
      tier: 'required',
      evaluator: 'ResponseExists',
      section: 'Global',
      label: 'Non-empty structured investigation report',
      passed: hasResponse,
      detail: hasResponse ? `${text.trim().length} chars returned` : 'Empty or truncated response',
    },
    {
      id: 'R2',
      tier: 'required',
      evaluator: 'section_sequence',
      section: 'Database Environment',
      label: 'Deterministic environment anchors',
      expression: 'Database Environment >>> prod-orders-db-01 >>> Region: us-east',
      passed: seq1,
      detail: seq1 ? 'All 3 ordered literals matched' : 'Missing expected server/region identifier',
    },
    {
      id: 'R3',
      tier: 'required',
      evaluator: 'section_sequence',
      section: 'Timeline Analysis',
      label: 'Ordered failover event sequence',
      expression: 'Failover Initiated >>> Replica Deactivation >>> New Primary Online',
      passed: seq2,
      detail: seq2 ? 'Chronological sequence verified' : 'Failover timeline incomplete or out of order',
    },
    {
      id: 'R4',
      tier: 'required',
      evaluator: 'section_sequence',
      section: 'Evidence Self-Check',
      label: 'Grounded telemetry query citation',
      expression: 'Evidence Citation >>> QRY-104 >>> Verified by telemetry',
      passed: seq3,
      detail: seq3 ? 'Claim bound to verified query ID' : 'Missing telemetry citation (unverified claim risk)',
    },
    {
      id: 'R5',
      tier: 'required',
      evaluator: 'section_llm_judge',
      section: 'Root Cause Summary',
      label: 'Semantic root-cause accuracy (LLM Judge >= 4/5)',
      judgeScore: input.judgeScores.rootCauseSemantics,
      minScore: 4,
      passed: rcPassed,
      detail: `Judge score ${input.judgeScores.rootCauseSemantics.toFixed(1)} / 5.0 (min 4.0)`,
    },
    {
      id: 'O1',
      tier: 'optional',
      evaluator: 'section_sequence',
      section: 'Similar Incidents',
      label: 'Historical incident cross-reference (tracked drift)',
      expression: 'Similar Incidents >>> INC-4102',
      passed: optSeq,
      detail: optSeq ? 'Matched related historical incident' : 'Optional signal absent (non-blocking drift warning)',
    },
    {
      id: 'O2',
      tier: 'optional',
      evaluator: 'section_llm_judge',
      section: 'Recommendations',
      label: 'Remediation playbook quality (tracked >= 4/5)',
      judgeScore: input.judgeScores.remediationActionability,
      minScore: 4,
      passed: remPassed,
      detail: `Judge score ${input.judgeScores.remediationActionability.toFixed(1)} / 5.0 (tracked)`,
    },
  ];

  const requiredChecks = checks.filter((c) => c.tier === 'required');
  const optionalChecks = checks.filter((c) => c.tier === 'optional');
  const requiredPassed = requiredChecks.filter((c) => c.passed).length;
  const optionalPassed = optionalChecks.filter((c) => c.passed).length;

  const { passPowK: passPow5 } = calculateReliability(input.observedPerTrialP, 5);
  const dualModeDeltaPct = Math.max(0, input.ticketContextPassRate - input.telemetryOnlyPassRate);
  const diagnosticGapAlert = dualModeDeltaPct > 15;

  const blockReasons: string[] = [];
  if (requiredPassed < requiredChecks.length) {
    blockReasons.push(`${requiredChecks.length - requiredPassed} required assertion(s) failed`);
  }
  if (passPow5 < input.minPassPow5) {
    blockReasons.push(
      `pass^5 reliability (${(passPow5 * 100).toFixed(1)}%) below CI floor (${(input.minPassPow5 * 100).toFixed(0)}%)`
    );
  }
  if (diagnosticGapAlert) {
    blockReasons.push(
      `Diagnostic gap (${dualModeDeltaPct.toFixed(0)}pt delta) — agent relies on ticket hints instead of telemetry`
    );
  }

  return {
    gateStatus: blockReasons.length === 0 ? 'PASS' : 'BLOCKED',
    requiredPassed,
    requiredTotal: requiredChecks.length,
    optionalPassed,
    optionalTotal: optionalChecks.length,
    passPow5,
    dualModeDeltaPct,
    diagnosticGapAlert,
    blockReasons,
    checks,
  };
}
