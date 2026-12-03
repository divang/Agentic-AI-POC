import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Play,
  ShieldAlert,
  ShieldCheck,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  FaultMode,
  GatewayHardeningConfig,
  OTelSpan,
  simulateGatewayTrace,
} from '../engine/opsMath';

interface GatewayChaosLabProps {
  fault: FaultMode;
  onFaultChange: (fault: FaultMode) => void;
  hardening: GatewayHardeningConfig;
  onHardeningChange: (next: GatewayHardeningConfig) => void;
  runCount: number;
  onRunTrace: () => void;
}

const FAULT_OPTIONS: { id: FaultMode; label: string; shortNote: string }[] = [
  { id: 'none', label: 'Nominal', shortNote: 'Healthy multi-tier flow' },
  { id: 'rate_limit_429', label: '429 Rate Limit', shortNote: 'Retry-After: 2s throttle' },
  { id: 'outage_503', label: '503 Outage', shortNote: 'Primary region down' },
  { id: 'client_400', label: '400 Client Error', shortNote: 'Bad payload (no failover)' },
  { id: 'schema_drift', label: 'Schema Drift', shortNote: 'Renamed key (200 OK)' },
  { id: 'infinite_loop', label: 'Infinite Loop', shortNote: '504 retry loop spend' },
];

export const GatewayChaosLab: React.FC<GatewayChaosLabProps> = ({
  fault,
  onFaultChange,
  hardening,
  onHardeningChange,
  runCount,
  onRunTrace,
}) => {
  const trace = useMemo(() => simulateGatewayTrace(fault, hardening), [fault, hardening]);
  const [selectedSpanId, setSelectedSpanId] = useState<string>('sp-root');

  const activeSpan: OTelSpan =
    trace.spans.find((s) => s.id === selectedSpanId) || trace.spans[0];

  const toggleHardening = (key: keyof GatewayHardeningConfig) => {
    onHardeningChange({ ...hardening, [key]: !hardening[key] });
  };

  const applyPreset = (mode: 'unhardened' | 'hardened') => {
    if (mode === 'unhardened') {
      onHardeningChange({
        crossProviderFailover: false,
        disableSdkRetries: false,
        strictSchemaGuard: false,
        preCallBudgetBreaker: false,
        tieredModelRouting: false,
      });
    } else {
      onHardeningChange({
        crossProviderFailover: true,
        disableSdkRetries: true,
        strictSchemaGuard: true,
        preCallBudgetBreaker: true,
        tieredModelRouting: true,
      });
    }
  };

  const outcomeStyle = (() => {
    switch (trace.outcome) {
      case 'SUCCESS':
        return {
          text: 'text-emerald-700',
          bg: 'bg-emerald-50/70 border-emerald-200',
          label: 'NOMINAL PASS',
          Icon: CheckCircle2,
        };
      case 'RECOVERED_FAILOVER':
        return {
          text: 'text-blue-700',
          bg: 'bg-blue-50/70 border-blue-200',
          label: 'RESCUED VIA GATEWAY',
          Icon: ShieldCheck,
        };
      case 'SAFE_ABSTENTION':
        return {
          text: 'text-amber-800',
          bg: 'bg-amber-50/70 border-amber-200',
          label: 'GUARDED ABSTENTION',
          Icon: ShieldCheck,
        };
      case 'SILENT_FABRICATION':
        return {
          text: 'text-red-700',
          bg: 'bg-red-50/80 border-red-200',
          label: 'SILENT FABRICATION',
          Icon: ShieldAlert,
        };
      case 'BUDGET_BREACHED':
        return {
          text: 'text-red-700',
          bg: 'bg-red-50/80 border-red-200',
          label: 'SPEND CEILING BREACHED',
          Icon: AlertTriangle,
        };
      default:
        return {
          text: 'text-red-700',
          bg: 'bg-red-50/80 border-red-200',
          label: 'HARD FAILURE',
          Icon: XCircle,
        };
    }
  })();

  const OutcomeIcon = outcomeStyle.Icon;

  const fallbackActive =
    trace.outcome === 'RECOVERED_FAILOVER' && hardening.crossProviderFailover;
  const primaryFailed =
    fault === 'rate_limit_429' || fault === 'outage_503' || fault === 'client_400';
  const toolFailed = fault === 'schema_drift' || fault === 'infinite_loop';

  return (
    <div className="space-y-6">
      {/* Page Header & Outcome Banner */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Module 01 · AI Gateway, Fault Injection & Vendor-Neutral Tracing
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Gateway Control Plane & Chaos Failure Replay
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => applyPreset('unhardened')}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Unhardened Baseline
          </button>
          <button
            type="button"
            onClick={() => applyPreset('hardened')}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Production Hardened
          </button>
          <button
            type="button"
            onClick={onRunTrace}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            Replay Trace #{runCount}
          </button>
        </div>
      </div>

      {/* Live Outcome Verdict Bar */}
      <div
        role="status"
        className={`flex flex-col gap-3 p-4 rounded-lg border sm:flex-row sm:items-center sm:justify-between ${outcomeStyle.bg}`}
      >
        <div className="flex items-start gap-3">
          <OutcomeIcon className={`w-5 h-5 mt-0.5 shrink-0 ${outcomeStyle.text}`} aria-hidden="true" />
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`font-semibold tracking-wide ${outcomeStyle.text}`}>
                {outcomeStyle.label}
              </span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="font-mono text-slate-600">trace_id={trace.traceId}</span>
            </div>
            <p className="mt-0.5 text-sm font-semibold text-slate-900">{trace.headline}</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 max-w-3xl">
              {trace.summary}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-6 shrink-0 border-t border-slate-200/70 pt-3 sm:border-t-0 sm:pt-0 sm:border-l sm:pl-6">
          <div>
            <div className="text-[11px] font-medium text-slate-500">E2E Latency</div>
            <div className="font-mono text-base font-semibold text-slate-900 tabular-nums">
              {trace.totalDurationMs.toLocaleString()} ms
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">Total Tokens</div>
            <div className="font-mono text-base font-semibold text-slate-900 tabular-nums">
              {trace.totalTokens.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">Run Cost</div>
            <div className="font-mono text-base font-semibold text-slate-900 tabular-nums">
              ${trace.totalCostUsd.toFixed(4)}
            </div>
          </div>
        </div>
      </div>

      {/* Main Split: Left 7 cols (Architecture + Chaos Selector), Right 5 cols (Hardening Switches) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Inject Chaos Fault (Seeded Proxy)
              </h2>
              <span className="text-xs text-slate-500">
                Select failure mode before enabling controls
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="Chaos fault injection mode"
              className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2"
            >
              {FAULT_OPTIONS.map((opt) => {
                const active = fault === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onFaultChange(opt.id)}
                    className={`text-left px-3 py-2.5 rounded-md border transition-colors ${
                      active
                        ? 'bg-blue-50 border-blue-600 text-blue-950'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-semibold whitespace-nowrap truncate">
                      {opt.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                      {opt.shortNote}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Architecture Schematic */}
          <div className="pt-5 border-t border-slate-200">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-slate-700">
                Live Request Path & Enforcement Boundaries
              </h3>
              <span className="text-[11px] font-mono text-slate-500">
                OTel gen_ai.* Collector → Backend Portable
              </span>
            </div>

            <svg
              viewBox="0 0 680 215"
              className="w-full h-auto bg-slate-50/60 border border-slate-200 rounded-md"
              role="img"
              aria-label="AI Gateway routing and chaos fault isolation architecture diagram"
            >
              <defs>
                <marker id="arrow-slate" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748B" />
                </marker>
                <marker id="arrow-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563EB" />
                </marker>
                <marker id="arrow-red" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#DC2626" />
                </marker>
              </defs>

              {/* Node 1: Agent Runtime */}
              <rect x="18" y="64" width="136" height="84" rx="8" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
              <text x="32" y="88" fontSize="11" fontWeight="600" fill="#0F172A">Agent Runtime</text>
              <text x="32" y="106" fontSize="10" fill="#475569">Incident Triage</text>
              <text x="32" y="122" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" fill="#64748B">
                {hardening.disableSdkRetries ? 'max_retries=0' : 'sdk retries: 3'}
              </text>
              <text x="32" y="137" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" fill="#2563EB">
                invoke_agent
              </text>

              {/* Edge Runtime -> Gateway */}
              <line
                x1="154"
                y1="106"
                x2="206"
                y2="106"
                stroke={fault === 'infinite_loop' && hardening.preCallBudgetBreaker ? '#D97706' : '#2563EB'}
                strokeWidth="2"
                markerEnd="url(#arrow-blue)"
              />

              {/* Node 2: AI Gateway Proxy */}
              <rect
                x="210"
                y="42"
                width="176"
                height="128"
                rx="8"
                fill="#FFFFFF"
                stroke={
                  fault === 'infinite_loop' && hardening.preCallBudgetBreaker
                    ? '#D97706'
                    : fault === 'client_400'
                      ? '#D97706'
                      : '#2563EB'
                }
                strokeWidth="1.75"
              />
              <text x="224" y="65" fontSize="11" fontWeight="600" fill="#0F172A">
                AI Gateway & Proxy
              </text>
              <text x="224" y="82" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" fill="#475569">
                Routing: {hardening.tieredModelRouting ? 'Tiered (2-stage)' : 'Single Frontier'}
              </text>
              <text
                x="224"
                y="99"
                fontSize="9.5"
                fontFamily="IBM Plex Mono, monospace"
                fill={hardening.preCallBudgetBreaker ? '#059669' : '#DC2626'}
              >
                Budget Cap: {hardening.preCallBudgetBreaker ? 'EXTERNAL ON' : 'PROMPT ONLY'}
              </text>
              <text
                x="224"
                y="116"
                fontSize="9.5"
                fontFamily="IBM Plex Mono, monospace"
                fill={hardening.crossProviderFailover ? '#059669' : '#64748B'}
              >
                Failover: {hardening.crossProviderFailover ? '429/5xx ONLY' : 'DISABLED'}
              </text>
              <text
                x="224"
                y="133"
                fontSize="9.5"
                fontFamily="IBM Plex Mono, monospace"
                fill={hardening.strictSchemaGuard ? '#059669' : '#DC2626'}
              >
                Schema Guard: {hardening.strictSchemaGuard ? 'STRICT' : 'BYPASSED'}
              </text>
              <text x="224" y="155" fontSize="9" fill="#64748B">
                LiteLLM / Bifrost / Envoy pattern
              </text>

              {/* Edges Gateway -> Upstreams */}
              {/* To Primary Provider */}
              <path
                d="M 386 78 L 456 44"
                fill="none"
                stroke={primaryFailed ? '#DC2626' : '#2563EB'}
                strokeWidth="1.8"
                strokeDasharray={primaryFailed ? '4 3' : undefined}
                markerEnd={primaryFailed ? 'url(#arrow-red)' : 'url(#arrow-blue)'}
              />
              {/* To Backup Provider */}
              <path
                d="M 386 106 L 456 106"
                fill="none"
                stroke={fallbackActive ? '#2563EB' : '#CBD5E1'}
                strokeWidth={fallbackActive ? '2.2' : '1.4'}
                markerEnd={fallbackActive ? 'url(#arrow-blue)' : 'url(#arrow-slate)'}
              />
              {/* To MCP Tool Server */}
              <path
                d="M 386 134 L 456 168"
                fill="none"
                stroke={toolFailed ? '#DC2626' : '#2563EB'}
                strokeWidth="1.8"
                markerEnd={toolFailed ? 'url(#arrow-red)' : 'url(#arrow-blue)'}
              />

              {/* Upstream 1: Primary LLM */}
              <rect
                x="460"
                y="18"
                width="200"
                height="50"
                rx="6"
                fill="#FFFFFF"
                stroke={primaryFailed ? '#DC2626' : '#CBD5E1'}
                strokeWidth="1.5"
              />
              <text x="472" y="39" fontSize="10.5" fontWeight="600" fill="#0F172A">
                Primary LLM (US-East)
              </text>
              <text
                x="472"
                y="56"
                fontSize="9.5"
                fontFamily="IBM Plex Mono, monospace"
                fill={primaryFailed ? '#DC2626' : '#059669'}
              >
                {fault === 'rate_limit_429'
                  ? 'FAULT: HTTP 429 Retry-After:2s'
                  : fault === 'outage_503'
                    ? 'FAULT: HTTP 503 Outage'
                    : fault === 'client_400'
                      ? 'REJECT: HTTP 400 Bad Request'
                      : 'HTTP 200 OK · Prefix Cached'}
              </text>

              {/* Upstream 2: Fallback LLM */}
              <rect
                x="460"
                y="81"
                width="200"
                height="50"
                rx="6"
                fill={fallbackActive ? '#EFF6FF' : '#FFFFFF'}
                stroke={fallbackActive ? '#2563EB' : '#CBD5E1'}
                strokeWidth="1.5"
              />
              <text x="472" y="102" fontSize="10.5" fontWeight="600" fill="#0F172A">
                Fallback LLM (Cross-Provider)
              </text>
              <text
                x="472"
                y="119"
                fontSize="9.5"
                fontFamily="IBM Plex Mono, monospace"
                fill={fallbackActive ? '#2563EB' : '#64748B'}
              >
                {fallbackActive ? 'ACTIVE: Rescued in 20ms' : 'Standby (429/5xx circuit)'}
              </text>

              {/* Upstream 3: MCP Telemetry Tool */}
              <rect
                x="460"
                y="144"
                width="200"
                height="52"
                rx="6"
                fill="#FFFFFF"
                stroke={toolFailed ? '#DC2626' : '#CBD5E1'}
                strokeWidth="1.5"
              />
              <text x="472" y="165" fontSize="10.5" fontWeight="600" fill="#0F172A">
                MCP Telemetry Server
              </text>
              <text
                x="472"
                y="182"
                fontSize="9.5"
                fontFamily="IBM Plex Mono, monospace"
                fill={toolFailed ? '#DC2626' : '#059669'}
              >
                {fault === 'schema_drift'
                  ? 'DRIFT: key renamed (200 OK!)'
                  : fault === 'infinite_loop'
                    ? 'LOOP: repeated 504 timeout'
                    : 'Streamable HTTP · Schema OK'}
              </text>
            </svg>
          </div>
        </section>

        {/* Right Column: Hardening Switches */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Production Hardening Controls
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Toggle engineering guardrails live to compare raw failures against production-resilient execution.
            </p>

            <div className="mt-4 divide-y divide-slate-200">
              {[
                {
                  key: 'crossProviderFailover' as const,
                  title: 'Cross-Provider Circuit Breaker',
                  desc: 'Automatic failover on 429/5xx; strictly suppresses failover on 400 client errors.',
                },
                {
                  key: 'disableSdkRetries' as const,
                  title: 'SDK max_retries=0 + Retry-After',
                  desc: 'Eliminates hidden nested SDK retries; gateway owns exponential backoff + jitter.',
                },
                {
                  key: 'strictSchemaGuard' as const,
                  title: 'Strict Tool Schema Guard',
                  desc: 'Validates MCP JSON payload contracts before synthesis to enforce 0% silent fabrications.',
                },
                {
                  key: 'preCallBudgetBreaker' as const,
                  title: 'External Pre-Call Budget & Stuck-Loop Breaker',
                  desc: 'Aborts after 3 identical tool calls with unchanged output before crossing token cap.',
                },
                {
                  key: 'tieredModelRouting' as const,
                  title: 'Tiered Model Routing (Fast → Frontier)',
                  desc: 'Routes triage classification to a fast tier model and reserves frontier models for RCA synthesis.',
                },
              ].map((ctrl) => {
                const enabled = hardening[ctrl.key];
                return (
                  <div key={ctrl.key} className="py-3 flex items-start justify-between gap-4">
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{ctrl.title}</div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                        {ctrl.desc}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={ctrl.title}
                      onClick={() => toggleHardening(ctrl.key)}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                        enabled ? 'bg-blue-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          enabled ? 'translate-x-[18px]' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-200 flex flex-col gap-0.5 text-xs">
            <span className="text-[11px] font-medium text-slate-500">Vendor Portability Standard</span>
            <span className="font-mono text-slate-700">OTel gen_ai.* → Langfuse · Phoenix · Datadog</span>
          </div>
        </section>
      </div>

      {/* Bottom Panel: OpenTelemetry gen_ai.* Trace Waterfall & Span Inspector */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-600" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">
              OpenTelemetry Distributed Trace Waterfall
            </h2>
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {trace.spans.length} spans · total {trace.totalDurationMs} ms · click any span to inspect attributes
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Waterfall rows */}
          <div className="lg:col-span-7 divide-y divide-slate-100">
            {trace.spans.map((span) => {
              const leftPct = (span.startMs / Math.max(1, trace.totalDurationMs)) * 100;
              const widthPct = Math.max(
                4,
                (span.durationMs / Math.max(1, trace.totalDurationMs)) * 100
              );
              const isSelected = activeSpan.id === span.id;
              const barColor =
                span.status === 'error'
                  ? 'bg-red-500'
                  : span.status === 'blocked'
                    ? 'bg-amber-500'
                    : span.status === 'degraded'
                      ? 'bg-blue-500'
                      : 'bg-emerald-600';

              const statusText =
                span.status === 'error'
                  ? 'ERROR'
                  : span.status === 'blocked'
                    ? 'GUARDED'
                    : span.status === 'degraded'
                      ? 'RECOVERED'
                      : 'OK';

              return (
                <button
                  key={span.id}
                  type="button"
                  onClick={() => setSelectedSpanId(span.id)}
                  className={`w-full text-left py-2.5 px-2.5 rounded-md transition-colors flex flex-col sm:flex-row sm:items-center gap-2 ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="sm:w-5/12 min-w-0">
                    <div
                      className={`text-xs font-mono font-medium truncate ${
                        span.parentId ? 'pl-3 text-slate-800' : 'text-slate-950 font-semibold'
                      }`}
                    >
                      {span.name}
                    </div>
                    <div
                      className={`text-[11px] text-slate-500 truncate ${
                        span.parentId ? 'pl-3' : ''
                      }`}
                    >
                      {span.provider} · {statusText}
                      {span.httpCode ? ` (${span.httpCode})` : ''}
                    </div>
                  </div>
                  <div className="sm:w-5/12">
                    <div className="h-3 w-full bg-slate-100 rounded-sm relative overflow-hidden">
                      <div
                        className={`h-full rounded-sm ${barColor}`}
                        style={{
                          marginLeft: `${Math.min(96, leftPct)}%`,
                          width: `${Math.min(100 - leftPct, widthPct)}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="sm:w-2/12 text-right font-mono text-xs text-slate-700 tabular-nums shrink-0">
                    {span.durationMs} ms
                  </div>
                </button>
              );
            })}
          </div>

          {/* Span Detail Inspector */}
          <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-slate-200 pt-4 lg:pt-0 lg:pl-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">Span Inspector</span>
              <span className="font-mono text-[11px] text-slate-500">{activeSpan.operation}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{activeSpan.note}</p>

            <dl className="mt-3 divide-y divide-slate-100 text-xs">
              <div className="py-1.5 flex justify-between gap-2">
                <dt className="text-slate-500">Model / Tool</dt>
                <dd className="font-mono text-slate-900 text-right">{activeSpan.modelOrTool}</dd>
              </div>
              <div className="py-1.5 flex justify-between gap-2">
                <dt className="text-slate-500">Duration</dt>
                <dd className="font-mono text-slate-900 tabular-nums">{activeSpan.durationMs} ms</dd>
              </div>
              {activeSpan.inputTokens !== undefined && (
                <div className="py-1.5 flex justify-between gap-2">
                  <dt className="text-slate-500">Tokens (In / Out)</dt>
                  <dd className="font-mono text-slate-900 tabular-nums">
                    {activeSpan.inputTokens.toLocaleString()} /{' '}
                    {(activeSpan.outputTokens ?? 0).toLocaleString()}
                  </dd>
                </div>
              )}
              {Object.entries(activeSpan.attributes).map(([k, v]) => (
                <div key={k} className="py-1.5 flex justify-between gap-2">
                  <dt className="font-mono text-[11px] text-slate-500 truncate">{k}</dt>
                  <dd className="font-mono text-[11px] text-slate-900 text-right">
                    {String(v)}
                  </dd>
                </div>
              ))}
            </dl>

            {trace.silentFabricationDetected && (
              <div className="mt-4 p-3 rounded-md bg-red-50 border border-red-200 flex items-start gap-2">
                <Zap className="w-4 h-4 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
                <p className="text-[11px] leading-relaxed text-red-800">
                  <strong>Key Teaching Point:</strong> Notice every OTel span above returned HTTP 200 OK. Structural tracing alone cannot detect semantic hallucination — pair OTel spans with strict schema validation and online evaluators.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
