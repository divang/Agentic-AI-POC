import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  History,
  Package,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';

type RolloutStage = 'shadow' | 'canary_5' | 'canary_25' | 'canary_50' | 'prod_100';

interface AuditEntry {
  id: string;
  timestamp: string;
  action: string;
  bundle: string;
  cacheEpoch: number;
  outcome: 'nominal' | 'warning' | 'rollback';
}

const STAGES: { id: RolloutStage; label: string; canaryPct: number; desc: string }[] = [
  { id: 'shadow', label: 'Shadow (0%)', canaryPct: 0, desc: 'Mirrors prod traffic offline; zero user impact.' },
  { id: 'canary_5', label: 'Canary 5%', canaryPct: 5, desc: 'Initial live slice with automated drift alarms.' },
  { id: 'canary_25', label: 'Canary 25%', canaryPct: 25, desc: 'Expanded cohort validating latency & cost.' },
  { id: 'canary_50', label: 'Canary 50%', canaryPct: 50, desc: 'High-confidence split before full cutover.' },
  { id: 'prod_100', label: 'Prod 100%', canaryPct: 100, desc: 'Alias promoted; old bundle retained for instant rollback.' },
];

export const RolloutRollbackLab: React.FC = () => {
  const [stage, setStage] = useState<RolloutStage>('canary_25');
  const [regressionInjected, setRegressionInjected] = useState<boolean>(false);
  const [cacheBustEnabled, setCacheBustEnabled] = useState<boolean>(true);
  const [cacheEpoch, setCacheEpoch] = useState<number>(14);
  const [activeProdAlias, setActiveProdAlias] = useState<string>('bundle-v2.4.1');
  const [staleCacheWarning, setStaleCacheWarning] = useState<boolean>(false);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([
    {
      id: 'ev-1',
      timestamp: '09:12:04 UTC',
      action: 'CI Quality Gate passed (Required 5/5 · pass^5 91.2% · 0 fabrications)',
      bundle: 'bundle-v2.5.0-rc1',
      cacheEpoch: 14,
      outcome: 'nominal',
    },
    {
      id: 'ev-2',
      timestamp: '09:14:22 UTC',
      action: 'Promoted candidate alias from Shadow → Canary 5% → Canary 25%',
      bundle: 'bundle-v2.5.0-rc1',
      cacheEpoch: 14,
      outcome: 'nominal',
    },
  ]);

  const currentStageObj = STAGES.find((s) => s.id === stage) || STAGES[0];
  const canaryTrafficPct = currentStageObj.canaryPct;
  const stableTrafficPct = 100 - canaryTrafficPct;

  const canaryPassRate = regressionInjected ? 68.4 : 96.2;
  const canaryLatencyMs = regressionInjected ? 2480 : 1140;
  const canaryFabricationPct = regressionInjected ? 11.5 : 0.0;
  const promotionBlocked = regressionInjected;

  const nowTime = () => {
    const d = new Date();
    return d.toISOString().slice(11, 19) + ' UTC';
  };

  const handleStageSelect = (nextStage: RolloutStage) => {
    if (promotionBlocked && (nextStage === 'canary_50' || nextStage === 'prod_100')) {
      return;
    }
    setStage(nextStage);
    setStaleCacheWarning(false);
    if (nextStage === 'prod_100') {
      setActiveProdAlias('bundle-v2.5.0-rc1');
    } else {
      setActiveProdAlias('bundle-v2.4.1');
    }
    setAuditLog((prev) => [
      {
        id: `ev-${Date.now()}`,
        timestamp: nowTime(),
        action: `Traffic split updated to ${STAGES.find((s) => s.id === nextStage)?.label}`,
        bundle: nextStage === 'prod_100' ? 'bundle-v2.5.0-rc1' : 'bundle-v2.4.1 / v2.5.0-rc1',
        cacheEpoch,
        outcome: 'nominal',
      },
      ...prev.slice(0, 5),
    ]);
  };

  const handleInjectRegression = () => {
    setRegressionInjected(true);
    if (stage === 'shadow') {
      setStage('canary_25');
    }
    setStaleCacheWarning(false);
    setAuditLog((prev) => [
      {
        id: `ev-${Date.now()}`,
        timestamp: nowTime(),
        action: 'DRIFT ALERT: Prompt regression spiked silent fabrications to 11.5% in Canary',
        bundle: 'bundle-v2.5.0-rc1',
        cacheEpoch,
        outcome: 'warning',
      },
      ...prev.slice(0, 5),
    ]);
  };

  const handleInstantRollback = () => {
    const nextEpoch = cacheBustEnabled ? cacheEpoch + 1 : cacheEpoch;
    setStage('shadow');
    setRegressionInjected(false);
    setActiveProdAlias('bundle-v2.4.1');
    setCacheEpoch(nextEpoch);
    setStaleCacheWarning(!cacheBustEnabled);
    setAuditLog((prev) => [
      {
        id: `ev-${Date.now()}`,
        timestamp: nowTime(),
        action: cacheBustEnabled
          ? `INSTANT ALIAS ROLLBACK (74ms): Repointed prod → bundle-v2.4.1 & bumped cache_epoch=${nextEpoch}`
          : 'ALIAS ROLLBACK (74ms) WITHOUT CACHE-BUST: Stale semantic cache still serving reverted prompt!',
        bundle: 'bundle-v2.4.1',
        cacheEpoch: nextEpoch,
        outcome: cacheBustEnabled ? 'rollback' : 'warning',
      },
      ...prev.slice(0, 5),
    ]);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Module 04 · Immutable Release Bundles, Progressive Delivery & Instant Rollback
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Shadow, Canary Rollout & Alias Rollback Console
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleInjectRegression}
            disabled={regressionInjected}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-300 rounded-md hover:bg-red-50 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
            Inject Prompt Regression
          </button>
          <button
            type="button"
            onClick={handleInstantRollback}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Instant Alias Rollback
          </button>
        </div>
      </div>

      {/* Regression or Stale-Cache Warning Banner */}
      {regressionInjected && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-red-50/85 border border-red-200 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="text-xs font-semibold text-red-800">
                CANARY REGRESSION DETECTED · PROMOTION BLOCKED
              </div>
              <p className="mt-0.5 text-xs text-red-700">
                Online evaluator detected Canary pass rate drop (96.2% → 68.4%) and 11.5% silent fabrications on bundle-v2.5.0-rc1. Execute Instant Alias Rollback to restore 100% traffic to bundle-v2.4.1 without redeploying containers.
              </p>
            </div>
          </div>
          <div className="sm:pl-4 sm:border-l sm:border-red-200 shrink-0">
            <div className="text-[11px] font-medium text-red-700">Blast Radius</div>
            <div className="font-mono text-xs font-semibold text-red-900 whitespace-nowrap tabular-nums">
              {canaryTrafficPct}% live traffic
            </div>
          </div>
        </div>
      )}

      {staleCacheWarning && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="text-xs font-semibold text-amber-900">
              STALE SEMANTIC CACHE WARNING
            </div>
            <p className="mt-0.5 text-xs text-amber-800">
              You rolled back the alias without cache-busting! Client-side and semantic caches keyed without bundle version hash will continue serving reverted bad completions until TTL expires. Enable Cache-Busting and roll back again.
            </p>
          </div>
        </div>
      )}

      {/* Immutable Composite Release Bundles Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2 min-w-0">
              <Package className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">
                Stable Production Bundle (bundle-v2.4.1)
              </h2>
            </div>
            <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums whitespace-nowrap shrink-0">
              {stableTrafficPct}% Traffic
            </span>
          </div>
          <dl className="mt-3 divide-y divide-slate-100 text-xs">
            <div className="py-2 flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <dt className="text-slate-500 shrink-0">Prompt Artifact SHA</dt>
              <dd className="font-mono text-slate-900 sm:text-right">sha256:9f4a21c8 (immutable)</dd>
            </div>
            <div className="py-2 flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <dt className="text-slate-500 shrink-0">Pinned Model + Params</dt>
              <dd className="font-mono text-slate-900 sm:text-right">claude-sonnet-4.5 · max_tokens=800</dd>
            </div>
            <div className="py-2 flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <dt className="text-slate-500 shrink-0">Tool Schema Contract</dt>
              <dd className="font-mono text-slate-900 sm:text-right">mcp-telemetry-v2.3 (strict)</dd>
            </div>
            <div className="py-2 flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <dt className="text-slate-500 shrink-0">Live Online Eval / Latency</dt>
              <dd className="font-mono font-semibold text-emerald-700 tabular-nums sm:text-right">
                96.4% pass · 1,120 ms p95 · 0.0% fab
              </dd>
            </div>
          </dl>
        </section>

        <section
          className={`bg-white border rounded-lg p-5 ${
            regressionInjected ? 'border-red-300' : 'border-slate-200'
          }`}
        >
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2 min-w-0">
              <GitBranch
                className={`w-4 h-4 shrink-0 ${regressionInjected ? 'text-red-600' : 'text-blue-600'}`}
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold text-slate-900">
                Candidate Release Bundle (bundle-v2.5.0-rc1)
              </h2>
            </div>
            <span
              className={`font-mono text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                regressionInjected ? 'text-red-700' : 'text-blue-700'
              }`}
            >
              {canaryTrafficPct}% Traffic
            </span>
          </div>
          <dl className="mt-3 divide-y divide-slate-100 text-xs">
            <div className="py-2 flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <dt className="text-slate-500 shrink-0">Prompt Artifact SHA</dt>
              <dd className="font-mono text-slate-900 sm:text-right">
                {regressionInjected ? 'sha256:bad71e09 (REGRESSED)' : 'sha256:3c81e7f2 (immutable)'}
              </dd>
            </div>
            <div className="py-2 flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <dt className="text-slate-500 shrink-0">Pinned Model + Params</dt>
              <dd className="font-mono text-slate-900 sm:text-right">claude-sonnet-4.5 · tiered-fast-v2</dd>
            </div>
            <div className="py-2 flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <dt className="text-slate-500 shrink-0">Tool Schema Contract</dt>
              <dd className="font-mono text-slate-900 sm:text-right">mcp-telemetry-v2.4 (strict)</dd>
            </div>
            <div className="py-2 flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <dt className="text-slate-500 shrink-0">Live Online Eval / Latency</dt>
              <dd
                className={`font-mono font-semibold tabular-nums sm:text-right ${
                  regressionInjected ? 'text-red-700' : 'text-blue-700'
                }`}
              >
                {canaryPassRate.toFixed(1)}% pass · {canaryLatencyMs.toLocaleString()} ms p95 ·{' '}
                {canaryFabricationPct.toFixed(1)}% fab
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Progressive Delivery Stage Selector + Cache Busting Switch */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Progressive Delivery Alias Controller
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Active production alias:{' '}
              <span className="font-mono font-semibold text-slate-900">{activeProdAlias}</span> ·
              Cache epoch:{' '}
              <span className="font-mono font-semibold text-slate-900">v{cacheEpoch}</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={cacheBustEnabled}
                onChange={(e) => setCacheBustEnabled(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Day-1 Cache-Busting on Rollback</span>
            </label>
          </div>
        </div>

        {/* Stage Step Buttons */}
        <div
          role="radiogroup"
          aria-label="Progressive rollout stage"
          className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-2"
        >
          {STAGES.map((st) => {
            const active = stage === st.id;
            const locked = promotionBlocked && (st.id === 'canary_50' || st.id === 'prod_100');
            return (
              <button
                key={st.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={locked}
                onClick={() => handleStageSelect(st.id)}
                className={`text-left p-3 rounded-md border transition-colors ${
                  active
                    ? 'bg-blue-50 border-blue-600 text-blue-950'
                    : locked
                      ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold whitespace-nowrap">{st.label}</div>
                <div className="mt-1 text-[11px] leading-snug text-slate-500">
                  {locked ? 'Blocked by CI/drift gate' : st.desc}
                </div>
              </button>
            );
          })}
        </div>

        {/* Traffic Split Visual Bar */}
        <div className="mt-5">
          <div className="flex justify-between text-xs mb-1.5">
            <span className="font-medium text-slate-700">
              Stable ({activeProdAlias}): {stableTrafficPct}%
            </span>
            <span className="font-medium text-slate-700">
              Candidate (bundle-v2.5.0-rc1): {canaryTrafficPct}%
            </span>
          </div>
          <div className="h-4 w-full rounded-sm overflow-hidden flex bg-slate-100 border border-slate-200">
            <div
              className="h-full bg-emerald-600 transition-all"
              style={{ width: `${stableTrafficPct}%` }}
            />
            <div
              className={`h-full transition-all ${
                regressionInjected ? 'bg-red-500' : 'bg-blue-600'
              }`}
              style={{ width: `${canaryTrafficPct}%` }}
            />
          </div>
        </div>

        {/* Audit Event Log */}
        <div className="mt-6 pt-5 border-t border-slate-200">
          <div className="flex items-center gap-2 mb-3">
            <History className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <h3 className="text-xs font-semibold text-slate-900">
              Immutable Release & Alias Audit Trail
            </h3>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {auditLog.map((entry) => (
              <div
                key={entry.id}
                className="py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {entry.outcome === 'nominal' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                  ) : entry.outcome === 'rollback' ? (
                    <RotateCcw className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" aria-hidden="true" />
                  )}
                  <span className="text-slate-800 truncate">{entry.action}</span>
                </div>
                <div className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                  {entry.bundle} · epoch={entry.cacheEpoch} · {entry.timestamp}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
