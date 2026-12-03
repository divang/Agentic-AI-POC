import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  FileText,
  FolderOpen,
  Play,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  AggregatedLiveTrace,
  LiveComponent,
  LiveLogEvent,
  MODEL_PRICING_TIERS,
  ShadowPricingTierId,
  aggregateLiveTraces,
  computeShadowCostUsd,
  parseJsonlLogStream,
} from '../engine/liveLogParser';

interface ServerStatus {
  logFilePath: string;
  ollamaConfigured: boolean;
  ollamaModel: string;
  eventCount: number;
}

type LogSourceMode = 'server' | 'browser_file';
type TriggerFault = 'none' | 'schema_drift' | 'rate_limit_429' | 'outage_503' | 'infinite_loop';

// Minimal typing for Chromium File System Access API
interface FileSystemFileHandleLike {
  name: string;
  getFile: () => Promise<File>;
}

const TRIGGER_FAULTS: { id: TriggerFault; label: string }[] = [
  { id: 'none', label: 'Nominal' },
  { id: 'schema_drift', label: 'Schema Drift' },
  { id: 'rate_limit_429', label: '429 Rate Limit' },
  { id: 'outage_503', label: '503 Outage' },
  { id: 'infinite_loop', label: 'Infinite Loop' },
];

const COMPONENT_FILTERS: { id: 'all' | LiveComponent; label: string }[] = [
  { id: 'all', label: 'All Components' },
  { id: 'agent-runtime', label: 'Agent' },
  { id: 'ai-gateway', label: 'AI Gateway' },
  { id: 'local-llm', label: 'Local LLM' },
  { id: 'mcp-telemetry', label: 'MCP Tool' },
];

function formatShortTime(iso: string): string {
  const match = iso.match(/T(\d{2}:\d{2}:\d{2})/);
  return match ? match[1] : iso.slice(0, 8);
}

export const LivePocConsole: React.FC = () => {
  const [sourceMode, setSourceMode] = useState<LogSourceMode>('server');
  const [events, setEvents] = useState<LiveLogEvent[]>([]);
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [pricingTier, setPricingTier] = useState<ShadowPricingTierId>('reasoning');
  const [triggerFault, setTriggerFault] = useState<TriggerFault>('schema_drift');
  const [triggerHardened, setTriggerHardened] = useState<boolean>(false);
  const [runningTrigger, setRunningTrigger] = useState<boolean>(false);
  const [componentFilter, setComponentFilter] = useState<'all' | LiveComponent>('all');
  const [rightTab, setRightTab] = useState<'traces' | 'setup'>('traces');
  const [selectedTraceId, setSelectedTraceId] = useState<string>('');
  const [errorBanner, setErrorBanner] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string>('');

  // Browser File System Access state
  const [watchedFileName, setWatchedFileName] = useState<string>('');
  const [fileWatchActive, setFileWatchActive] = useState<boolean>(false);
  const fileHandleRef = useRef<FileSystemFileHandleLike | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchServerLogs = useCallback(async () => {
    try {
      const [statusRes, logsRes] = await Promise.all([
        fetch('/api/live/status'),
        fetch('/api/live/logs'),
      ]);
      if (statusRes.ok) {
        const st = (await statusRes.json()) as ServerStatus;
        setStatus(st);
      }
      if (logsRes.ok) {
        const payload = (await logsRes.json()) as { events: LiveLogEvent[] };
        setEvents(payload.events || []);
      }
      setErrorBanner('');
    } catch {
      setErrorBanner('Could not reach /api/live/logs on local server.');
    }
  }, []);

  // Poll server logs when in server mode
  useEffect(() => {
    if (sourceMode !== 'server') return;
    fetchServerLogs();
    const id = window.setInterval(fetchServerLogs, 1800);
    return () => window.clearInterval(id);
  }, [sourceMode, fetchServerLogs]);

  // Poll local file handle when user granted browser file access
  useEffect(() => {
    if (sourceMode !== 'browser_file' || !fileWatchActive || !fileHandleRef.current) return;
    let cancelled = false;

    const readHandle = async () => {
      try {
        const handle = fileHandleRef.current;
        if (!handle) return;
        const file = await handle.getFile();
        const text = await file.text();
        if (!cancelled) {
          setEvents(parseJsonlLogStream(text, 1));
          setErrorBanner('');
        }
      } catch {
        if (!cancelled) {
          setErrorBanner('Local file permission expired or file moved. Click Grant Local File Access again.');
          setFileWatchActive(false);
        }
      }
    };

    readHandle();
    const id = window.setInterval(readHandle, 1200);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [sourceMode, fileWatchActive]);

  const handleGrantLocalFileAccess = async () => {
    setErrorBanner('');
    const picker = (
      window as unknown as {
        showOpenFilePicker?: (opts?: unknown) => Promise<FileSystemFileHandleLike[]>;
      }
    ).showOpenFilePicker;

    if (typeof picker === 'function') {
      try {
        const handles = await picker({
          multiple: false,
          types: [
            {
              description: 'AgentOps JSONL Log Files',
              accept: { 'text/plain': ['.jsonl', '.ndjson', '.log'] },
            },
          ],
        });
        if (handles && handles[0]) {
          fileHandleRef.current = handles[0];
          setWatchedFileName(handles[0].name);
          setSourceMode('browser_file');
          setFileWatchActive(true);
          return;
        }
      } catch (err) {
        // User cancelled or iframe restricted showOpenFilePicker — fall back smoothly
        if ((err as Error)?.name === 'AbortError') return;
      }
    }

    // Universal fallback for iframes or non-Chromium browsers
    fileInputRef.current?.click();
  };

  const handleFallbackFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    fileHandleRef.current = null;
    setWatchedFileName(file.name);
    setSourceMode('browser_file');
    setFileWatchActive(false);
    setEvents(parseJsonlLogStream(text, 1));
    setErrorBanner('');
    e.target.value = '';
  };

  const handleRunLiveTrigger = async () => {
    setRunningTrigger(true);
    setErrorBanner('');
    try {
      const res = await fetch('/api/live/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fault: triggerFault,
          hardened: triggerHardened,
        }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as { traceId: string };
      setSourceMode('server');
      setSelectedTraceId(data.traceId);
      setRightTab('traces');
      await fetchServerLogs();
    } catch {
      setErrorBanner('Live E2E trigger failed — confirm Express server is running on port 3000.');
    } finally {
      setRunningTrigger(false);
    }
  };

  const handleClearLogs = async () => {
    if (sourceMode === 'server') {
      await fetch('/api/live/logs', { method: 'DELETE' });
      await fetchServerLogs();
    } else {
      setEvents([]);
    }
    setSelectedTraceId('');
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(''), 1800);
  };

  const traces: AggregatedLiveTrace[] = useMemo(
    () => aggregateLiveTraces(events, pricingTier),
    [events, pricingTier]
  );

  const activeTrace =
    traces.find((t) => t.traceId === selectedTraceId) ?? traces[0] ?? null;

  const totals = useMemo(() => {
    let prompt = 0;
    let completion = 0;
    for (const ev of events) {
      prompt += ev.promptTokens;
      completion += ev.completionTokens;
    }
    const shadowUsd = computeShadowCostUsd(prompt, completion, pricingTier);
    return {
      prompt,
      completion,
      totalTokens: prompt + completion,
      shadowUsd,
    };
  }, [events, pricingTier]);

  const filteredEvents = useMemo(() => {
    const list =
      componentFilter === 'all'
        ? events
        : events.filter((e) => e.component === componentFilter);
    return [...list].reverse();
  }, [events, componentFilter]);

  const selectedTierObj =
    MODEL_PRICING_TIERS.find((t) => t.id === pricingTier) ?? MODEL_PRICING_TIERS[1];

  const verdictBadge = (verdict: AggregatedLiveTrace['verdict']) => {
    switch (verdict) {
      case 'NOMINAL':
        return { text: 'text-emerald-700', label: 'NOMINAL', Icon: CheckCircle2 };
      case 'FAILOVER_RECOVERED':
        return { text: 'text-blue-700', label: 'FAILOVER OK', Icon: ShieldCheck };
      case 'GUARDED_ABSTENTION':
        return { text: 'text-amber-800', label: 'GUARD BLOCKED', Icon: ShieldCheck };
      case 'SILENT_FABRICATION':
        return { text: 'text-red-700', label: 'FABRICATION', Icon: ShieldAlert };
      default:
        return { text: 'text-red-700', label: 'ERROR', Icon: XCircle };
    }
  };

  const statusColor = (st: LiveLogEvent['status']) => {
    switch (st) {
      case 'OK':
        return 'text-emerald-700';
      case 'FAILOVER':
        return 'text-blue-700';
      case 'WARN':
      case 'BLOCKED':
        return 'text-amber-800';
      default:
        return 'text-red-700';
    }
  };

  const dockerUpCmd = `cd local-poc && docker compose up -d\ndocker exec -it agentops-ollama ollama pull llama3.2:3b`;
  const curlTriggerCmd = `curl -X POST "http://localhost:4102/run?fault=schema_drift&hardened=false"`;
  const curlIngestCmd = `curl -X POST http://localhost:3000/api/live/logs \\\n  -H "Content-Type: application/json" \\\n  -d '{"traceId":"local-1","component":"local-llm","spanName":"chat.rca","status":"OK","httpCode":200,"latencyMs":420,"promptTokens":3400,"completionTokens":480,"localModel":"ollama/llama3.2:3b","message":"RCA generated locally for $0"}'`;

  return (
    <div className="space-y-6">
      {/* Hidden fallback file input for browsers/iframes without showOpenFilePicker */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".jsonl,.ndjson,.log,.txt"
        onChange={handleFallbackFileUpload}
        className="hidden"
        aria-label="Upload local JSONL log file"
      />

      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Module 06 · Local Docker Stack, Free Ollama LLM &amp; Live Log Ingestion
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Live Local POC &amp; Real-Time Log Stream
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleGrantLocalFileAccess}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            Grant Local File Access
          </button>
          <button
            type="button"
            onClick={handleClearLogs}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            Clear Logs
          </button>
          <button
            type="button"
            onClick={handleRunLiveTrigger}
            disabled={runningTrigger}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            {runningTrigger ? 'Executing E2E...' : 'Run Live E2E Incident'}
          </button>
        </div>
      </div>

      {errorBanner && (
        <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {errorBanner}
        </div>
      )}

      {/* Shadow Cloud Pricing & Free Local LLM Banner */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">
                Free Local Execution → Shadow Cloud Cost Projector
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Hit your free local Ollama model on Docker (<span className="font-mono text-slate-700">$0.00</span> spent), then switch the billing tier below to show mentees the real cloud cost of the exact captured token counts.
            </p>
          </div>

          <div className="flex flex-col gap-1.5 sm:min-w-[280px]">
            <label htmlFor="shadow-pricing-select" className="text-[11px] font-medium text-slate-500">
              Simulated Cloud Model Pricing Tier
            </label>
            <select
              id="shadow-pricing-select"
              value={pricingTier}
              onChange={(e) => setPricingTier(e.target.value as ShadowPricingTierId)}
              className="px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
            >
              {MODEL_PRICING_TIERS.map((tier) => (
                <option key={tier.id} value={tier.id}>
                  {tier.label}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-slate-500">{selectedTierObj.note}</span>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Actual Local LLM Spend</div>
            <div className="mt-0.5 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
              $0.0000
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {status?.ollamaConfigured
                ? `Live Ollama (${status.ollamaModel})`
                : 'Local sandbox / Docker JSONL'}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">Simulated Cloud Bill</div>
            <div className="mt-0.5 font-mono text-xl font-semibold text-blue-700 tabular-nums">
              ${totals.shadowUsd.toFixed(4)}
            </div>
            <div className="text-[11px] text-slate-500 truncate">{selectedTierObj.exampleModels}</div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">Captured Tokens (In / Out)</div>
            <div className="mt-0.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {totals.totalTokens.toLocaleString()}
            </div>
            <div className="text-[11px] font-mono text-slate-500 tabular-nums">
              {totals.prompt.toLocaleString()} in · {totals.completion.toLocaleString()} out
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">Active Log Feed</div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 truncate">
              {sourceMode === 'browser_file'
                ? watchedFileName || 'Local file'
                : status?.logFilePath || 'logs/agentops.jsonl'}
            </div>
            <div className="text-[11px] text-slate-500">
              {sourceMode === 'browser_file'
                ? fileWatchActive
                  ? 'Browser live-tailing local file (1.2s)'
                  : 'Loaded local JSONL snapshot'
                : `${events.length} events · ${traces.length} E2E traces`}
            </div>
          </div>
        </div>
      </section>

      {/* Live Source & E2E Trigger Control Strip */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-700 mr-1">Log Source:</span>
          <button
            type="button"
            onClick={() => setSourceMode('server')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
              sourceMode === 'server'
                ? 'bg-blue-50 border-blue-600 text-blue-900'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Server Stream (/api/live/logs)
          </button>
          <button
            type="button"
            onClick={handleGrantLocalFileAccess}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
              sourceMode === 'browser_file'
                ? 'bg-blue-50 border-blue-600 text-blue-900'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Browser Local File ({watchedFileName || 'Pick .jsonl'})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 lg:border-t-0 lg:pt-0">
          <label htmlFor="live-fault-select" className="text-xs font-semibold text-slate-700">
            E2E Trigger Fault:
          </label>
          <select
            id="live-fault-select"
            value={triggerFault}
            onChange={(e) => setTriggerFault(e.target.value as TriggerFault)}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md"
          >
            {TRIGGER_FAULTS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md cursor-pointer">
            <input
              type="checkbox"
              checked={triggerHardened}
              onChange={(e) => setTriggerHardened(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            Hardened Guardrails
          </label>
        </div>
      </section>

      {/* Main Split: Live JSONL Stream (7 cols) + Trace Inspector / Docker Setup (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live Component Log Stream */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">
                Live Component Log Stream (agentops.jsonl)
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {COMPONENT_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setComponentFilter(f.id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                    componentFilter === f.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredEvents.length === 0 ? (
            <div className="py-12 text-center">
              <Terminal className="w-7 h-7 text-slate-300 mx-auto" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                No live logs captured yet
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                Click <strong>Run Live E2E Incident</strong> above to write real component spans to{' '}
                <span className="font-mono">logs/agentops.jsonl</span>, or click{' '}
                <strong>Grant Local File Access</strong> to tail logs from your local Docker containers.
              </p>
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto max-h-[460px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-white">
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Component</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3 text-right">Tokens</th>
                    <th className="py-2 pr-3 text-right">ms</th>
                    <th className="py-2">Event &amp; Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredEvents.map((ev) => (
                    <tr
                      key={`${ev.seq}-${ev.traceId}`}
                      onClick={() => {
                        setSelectedTraceId(ev.traceId);
                        setRightTab('traces');
                      }}
                      className={`cursor-pointer transition-colors ${
                        activeTrace?.traceId === ev.traceId
                          ? 'bg-blue-50/50'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2 pr-3 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {formatShortTime(ev.timestamp)}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[11px] font-medium text-slate-800 whitespace-nowrap">
                        {ev.component}
                      </td>
                      <td className={`py-2 pr-3 font-mono text-[11px] font-semibold whitespace-nowrap ${statusColor(ev.status)}`}>
                        {ev.status} ({ev.httpCode})
                      </td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-slate-700 text-right whitespace-nowrap tabular-nums">
                        {ev.promptTokens + ev.completionTokens > 0
                          ? (ev.promptTokens + ev.completionTokens).toLocaleString()
                          : '—'}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-slate-600 text-right whitespace-nowrap tabular-nums">
                        {ev.latencyMs}
                      </td>
                      <td className="py-2 min-w-[220px]">
                        <div className="font-mono text-[11px] font-medium text-slate-900">
                          {ev.spanName}
                        </div>
                        <div className="text-[11px] text-slate-500 leading-snug">
                          {ev.message}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right: E2E Trace Inspector + Local Docker Setup Guide */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div role="tablist" aria-label="Inspector panel mode" className="flex items-center gap-1">
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'traces'}
                onClick={() => setRightTab('traces')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  rightTab === 'traces'
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                E2E Traces ({traces.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'setup'}
                onClick={() => setRightTab('setup')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  rightTab === 'setup'
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                Docker + Ollama Setup
              </button>
            </div>
            {sourceMode === 'server' && (
              <button
                type="button"
                onClick={fetchServerLogs}
                aria-label="Refresh server logs"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded border border-slate-200"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {rightTab === 'traces' ? (
            <div className="mt-4 space-y-4">
              {traces.length === 0 ? (
                <p className="text-xs text-slate-500 leading-relaxed">
                  Captured E2E traces will group here automatically by <span className="font-mono">traceId</span>, showing actual <span className="font-mono">$0.00</span> local cost alongside projected cloud model spend per 10,000 runs.
                </p>
              ) : (
                <>
                  <div className="space-y-1.5 max-h-[180px] overflow-y-auto">
                    {traces.map((tr) => {
                      const badge = verdictBadge(tr.verdict);
                      const BadgeIcon = badge.Icon;
                      const selected = activeTrace?.traceId === tr.traceId;
                      return (
                        <button
                          key={tr.traceId}
                          type="button"
                          onClick={() => setSelectedTraceId(tr.traceId)}
                          className={`w-full text-left px-3 py-2 rounded-md border flex items-center justify-between gap-2 transition-colors ${
                            selected
                              ? 'bg-blue-50 border-blue-600'
                              : 'bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-mono text-xs font-semibold text-slate-900 truncate">
                              {tr.traceId}
                            </div>
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              {tr.events.length} spans · {tr.totalLatencyMs} ms ·{' '}
                              {(tr.totalPromptTokens + tr.totalCompletionTokens).toLocaleString()} tok
                            </div>
                          </div>
                          <span className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold shrink-0 ${badge.text}`}>
                            <BadgeIcon className="w-3.5 h-3.5" aria-hidden="true" />
                            {badge.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {activeTrace && (
                    <div className="pt-4 border-t border-slate-200 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900">
                          Trace Economics: <span className="font-mono">{activeTrace.traceId}</span>
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {activeTrace.localModel}
                        </span>
                      </div>

                      <dl className="divide-y divide-slate-100 text-xs">
                        <div className="py-1.5 flex justify-between gap-3">
                          <dt className="text-slate-500">Your Laptop Cost (Ollama)</dt>
                          <dd className="font-mono font-semibold text-emerald-700 tabular-nums">
                            $0.0000
                          </dd>
                        </div>
                        <div className="py-1.5 flex justify-between gap-3">
                          <dt className="text-slate-500">Cloud Cost (This Run)</dt>
                          <dd className="font-mono font-semibold text-blue-700 tabular-nums">
                            ${activeTrace.shadowCloudCostUsd.toFixed(4)}
                          </dd>
                        </div>
                        <div className="py-1.5 flex justify-between gap-3">
                          <dt className="text-slate-500">Projected 10k Prod Runs</dt>
                          <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                            ${activeTrace.projected10kRunsUsd.toLocaleString()}
                          </dd>
                        </div>
                        <div className="py-1.5 flex justify-between gap-3">
                          <dt className="text-slate-500">End-to-End Duration</dt>
                          <dd className="font-mono text-slate-900 tabular-nums">
                            {activeTrace.totalLatencyMs.toLocaleString()} ms
                          </dd>
                        </div>
                      </dl>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-4 text-xs">
              <p className="text-slate-600 leading-relaxed">
                All local Docker containers (<span className="font-mono text-slate-800">ollama</span>,{' '}
                <span className="font-mono text-slate-800">ai-gateway</span>,{' '}
                <span className="font-mono text-slate-800">chaos-telemetry-mcp</span>,{' '}
                <span className="font-mono text-slate-800">incident-agent</span>) mount{' '}
                <span className="font-mono text-slate-800">./logs/agentops.jsonl</span> and POST spans to{' '}
                <span className="font-mono text-slate-800">/api/live/logs</span>.
              </p>

              {[
                { id: 'docker', label: '1. Start Local Docker + Pull Free Ollama Model', cmd: dockerUpCmd },
                { id: 'trigger', label: '2. Trigger Real Docker Agent Chaos Run', cmd: curlTriggerCmd },
                { id: 'ingest', label: '3. Or POST Any Custom Component Log Directly', cmd: curlIngestCmd },
              ].map((block) => (
                <div key={block.id} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800">{block.label}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(block.id, block.cmd)}
                      className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-800"
                    >
                      {copiedId === block.id ? (
                        <>
                          <Check className="w-3 h-3" aria-hidden="true" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" aria-hidden="true" /> Copy
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="p-2.5 rounded-md bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
                    {block.cmd}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
