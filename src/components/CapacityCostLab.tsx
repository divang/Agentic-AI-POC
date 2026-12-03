import React, { useMemo, useState } from 'react';
import { Cpu, Gauge, Layers } from 'lucide-react';
import {
  calculateCapacity,
  calculateLoopTokenEconomics,
} from '../engine/opsMath';
import { GPU_ECONOMICS_DATA, SERVING_ENGINES } from '../data/demoContent';

export const CapacityCostLab: React.FC = () => {
  // Part 1: Hosted API RPM vs TPM Capacity Math
  const [tpmLimit, setTpmLimit] = useState<number>(400_000);
  const [rpmLimit, setRpmLimit] = useState<number>(500);
  const [avgInputTokens, setAvgInputTokens] = useState<number>(3500);
  const [maxTokensReserve, setMaxTokensReserve] = useState<number>(4096);
  const actualOutputTokens = 380;

  const capacity = useMemo(
    () =>
      calculateCapacity({
        rpmLimit,
        tpmLimit,
        avgInputTokens,
        maxTokensReserve,
        actualOutputTokens,
      }),
    [rpmLimit, tpmLimit, avgInputTokens, maxTokensReserve]
  );

  // Part 2: Quadratic Loop Token Growth & Prefix Caching
  const [loopSteps, setLoopSteps] = useState<number>(20);
  const [prefixCacheOn, setPrefixCacheOn] = useState<boolean>(true);
  const [mutateToolOrder, setMutateToolOrder] = useState<boolean>(false);

  const loopEcon = useMemo(
    () =>
      calculateLoopTokenEconomics({
        steps: loopSteps,
        baseSystemTokens: 4000,
        appendedPerStep: 800,
        outputPerStep: 250,
        prefixCacheEnabled: prefixCacheOn,
        cacheBrokenAtStep: mutateToolOrder ? Math.max(2, Math.floor(loopSteps / 2)) : null,
      }),
    [loopSteps, prefixCacheOn, mutateToolOrder]
  );

  const maxStepTokens = loopEcon.stepsData[loopEcon.stepsData.length - 1]?.totalInputTokens || 20000;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-slate-500">
          Module 03 · Capacity Planning, Quadratic Loop Economics & Serving Hardware
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
          Rate Limits, Prefix Caching & Inference Unit Economics
        </h1>
      </div>

      {/* Section 1: Hosted API RPM vs TPM Upfront Reservation */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-blue-600" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Hosted API Capacity Math: Upfront max_tokens TPM Reservation
              </h2>
              <p className="text-xs text-slate-500">
                Providers reserve (input_tokens + max_tokens) against TPM upfront — over-allocating max_tokens starves throughput.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTpmLimit(400_000);
                setRpmLimit(500);
                setAvgInputTokens(3500);
                setMaxTokensReserve(4096);
              }}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${
                maxTokensReserve === 4096
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Untrimmed (4,096)
            </button>
            <button
              type="button"
              onClick={() => {
                setTpmLimit(400_000);
                setRpmLimit(500);
                setAvgInputTokens(3500);
                setMaxTokensReserve(800);
              }}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${
                maxTokensReserve === 800
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Tuned (800)
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Controls */}
          <div className="lg:col-span-5 space-y-4">
            <div>
              <div className="flex justify-between text-xs font-medium">
                <label htmlFor="slider-max-tokens" className="text-slate-700">
                  Reserved max_tokens Parameter
                </label>
                <span className="font-mono font-semibold text-blue-700 tabular-nums">
                  {maxTokensReserve.toLocaleString()} tokens
                </span>
              </div>
              <input
                id="slider-max-tokens"
                type="range"
                min={400}
                max={4096}
                step={64}
                value={maxTokensReserve}
                onChange={(e) => setMaxTokensReserve(Number(e.target.value))}
                className="w-full mt-1.5"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium">
                <label htmlFor="slider-avg-input" className="text-slate-700">
                  Avg Input Prompt Tokens
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {avgInputTokens.toLocaleString()} tokens
                </span>
              </div>
              <input
                id="slider-avg-input"
                type="range"
                min={500}
                max={8000}
                step={250}
                value={avgInputTokens}
                onChange={(e) => setAvgInputTokens(Number(e.target.value))}
                className="w-full mt-1.5"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <div>
                <div className="flex justify-between text-[11px]">
                  <label htmlFor="slider-tpm" className="text-slate-600">TPM Ceiling</label>
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {(tpmLimit / 1000).toFixed(0)}k
                  </span>
                </div>
                <input
                  id="slider-tpm"
                  type="range"
                  min={100_000}
                  max={1_000_000}
                  step={50_000}
                  value={tpmLimit}
                  onChange={(e) => setTpmLimit(Number(e.target.value))}
                  className="w-full mt-1"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px]">
                  <label htmlFor="slider-rpm" className="text-slate-600">RPM Ceiling</label>
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {rpmLimit}
                  </span>
                </div>
                <input
                  id="slider-rpm"
                  type="range"
                  min={100}
                  max={1000}
                  step={50}
                  value={rpmLimit}
                  onChange={(e) => setRpmLimit(Number(e.target.value))}
                  className="w-full mt-1"
                />
              </div>
            </div>
          </div>

          {/* Throughput Bar Visualization */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-3 gap-4 pb-4 border-b border-slate-200">
              <div>
                <div className="text-[11px] font-medium text-slate-500">Effective Throughput</div>
                <div className="mt-0.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {capacity.effectiveRpm} <span className="text-xs font-normal text-slate-500">req/min</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Bound by <strong>{capacity.bindingLimit}</strong> ceiling
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500">vs 4,096 Baseline</div>
                <div
                  className={`mt-0.5 font-mono text-2xl font-semibold tabular-nums ${
                    capacity.capacityGainPct > 0 ? 'text-emerald-700' : 'text-slate-700'
                  }`}
                >
                  {capacity.capacityGainPct >= 0 ? '+' : ''}
                  {capacity.capacityGainPct.toFixed(1)}%
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Baseline: {capacity.baseline4096Rpm} req/min
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500">Apparent vs Reserved TPM</div>
                <div className="mt-0.5 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
                  {capacity.apparentTpmUtilizationPct.toFixed(0)}%
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Real billed TPM (while 429ing at 100% reserved)
                </div>
              </div>
            </div>

            {/* Horizontal Bars */}
            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-600">Untrimmed Baseline (max_tokens = 4,096)</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-800">
                    {capacity.baseline4096Rpm} req/min
                  </span>
                </div>
                <div className="h-3.5 w-full bg-slate-100 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all"
                    style={{ width: `${Math.min(100, (capacity.baseline4096Rpm / rpmLimit) * 100)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="font-medium text-slate-900">
                    Current Setting (max_tokens = {maxTokensReserve.toLocaleString()})
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-blue-700">
                    {capacity.effectiveRpm} req/min
                  </span>
                </div>
                <div className="h-3.5 w-full bg-slate-100 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all"
                    style={{ width: `${Math.min(100, (capacity.effectiveRpm / rpmLimit) * 100)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-500">Nominal RPM Cap (Unreachable if TPM binds first)</span>
                  <span className="font-mono tabular-nums text-slate-500">{rpmLimit} req/min</span>
                </div>
                <div className="h-2.5 w-full bg-slate-200 rounded-sm" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Quadratic Loop Token Growth & Prefix Caching */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Quadratic Context Growth & Prefix Caching Economics
              </h2>
              <p className="text-xs text-slate-500">
                Every step re-sends system prompt + tool definitions + prior history. Keep prompts & tool ordering static to preserve 90% cache read discounts.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={prefixCacheOn}
              onClick={() => setPrefixCacheOn((v) => !v)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 transition-colors ${
                prefixCacheOn
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Prefix Cache: {prefixCacheOn ? 'ON (90% off)' : 'OFF'}
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={mutateToolOrder}
              disabled={!prefixCacheOn}
              onClick={() => setMutateToolOrder((v) => !v)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 ${
                mutateToolOrder && prefixCacheOn
                  ? 'bg-red-600 text-white border-red-600'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {mutateToolOrder ? 'Tool Order Mutated Mid-Loop' : 'Simulate Cache-Busting'}
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
          <div className="lg:col-span-8">
            <div className="flex items-center justify-between mb-2 text-xs">
              <div className="flex items-center gap-4 text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                  Cached Prefix ($0.30/1M)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-red-500 inline-block" />
                  Fresh Uncached ($3.00/1M)
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                4,000 base + 800/step · {loopSteps} steps
              </span>
            </div>

            <svg
              viewBox="0 0 620 190"
              className="w-full h-auto border border-slate-200 rounded-md bg-slate-50/40"
              role="img"
              aria-label={`Stacked bar chart showing quadratic input token growth across ${loopSteps} agent loop steps`}
            >
              {loopEcon.stepsData.map((d, idx) => {
                const barSpace = 580 / loopSteps;
                const barW = Math.max(6, barSpace - 4);
                const x = 22 + idx * barSpace;
                const totalH = (d.totalInputTokens / maxStepTokens) * 145;
                const cachedH = (d.cachedInputTokens / maxStepTokens) * 145;
                const freshH = totalH - cachedH;
                const baseY = 165;

                return (
                  <g key={d.step}>
                    {cachedH > 0 && (
                      <rect
                        x={x}
                        y={baseY - cachedH}
                        width={barW}
                        height={cachedH}
                        fill="#2563EB"
                      />
                    )}
                    <rect
                      x={x}
                      y={baseY - totalH}
                      width={barW}
                      height={Math.max(2, freshH)}
                      fill={d.cacheInvalidated ? '#B91C1C' : '#EF4444'}
                    />
                    {(d.step === 1 || d.step === loopSteps || d.step % 5 === 0 || d.cacheInvalidated) && (
                      <text
                        x={x + barW / 2}
                        y={180}
                        textAnchor="middle"
                        fontSize="9"
                        fontFamily="IBM Plex Mono, monospace"
                        fill={d.cacheInvalidated ? '#B91C1C' : '#64748B'}
                        fontWeight={d.cacheInvalidated ? '600' : '400'}
                      >
                        {d.cacheInvalidated ? `S${d.step}!` : d.step}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="lg:col-span-4 space-y-4">
            <div>
              <div className="flex justify-between text-xs font-medium">
                <label htmlFor="slider-loop-steps" className="text-slate-700">
                  Agent Loop Steps
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {loopSteps} steps
                </span>
              </div>
              <input
                id="slider-loop-steps"
                type="range"
                min={5}
                max={30}
                step={1}
                value={loopSteps}
                onChange={(e) => setLoopSteps(Number(e.target.value))}
                className="w-full mt-1.5"
              />
            </div>

            <dl className="divide-y divide-slate-200 text-xs">
              <div className="py-2 flex justify-between">
                <dt className="text-slate-500">Total Input Tokens / Run</dt>
                <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                  {loopEcon.totalInputTokens.toLocaleString()}
                </dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-slate-500">Input : Output Ratio</dt>
                <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                  {loopEcon.inputToOutputRatio.toFixed(1)} : 1
                </dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-slate-500">Uncached Cost / 10k Runs</dt>
                <dd className="font-mono text-slate-600 line-through tabular-nums">
                  ${Math.round(loopEcon.uncachedCostPer10kRuns).toLocaleString()}
                </dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="font-medium text-slate-900">Effective Cost / 10k Runs</dt>
                <dd className="font-mono font-semibold text-emerald-700 tabular-nums">
                  ${Math.round(loopEcon.effectiveCostPer10kRuns).toLocaleString()} (-
                  {loopEcon.savingsPct.toFixed(1)}%)
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* Section 3: Self-Hosted GPU & Serving Stack Economics */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-center gap-2 pb-4 border-b border-slate-200">
          <Cpu className="w-4 h-4 text-blue-600" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Self-Hosted Serving Economics: Cost per 1M Output Tokens (H200 FP8 vs B200 FP4)
            </h2>
            <p className="text-xs text-slate-500">
              Evaluate Hopper vs Blackwell by cost per 1M output tokens rather than hourly GPU rental rate — validate FP4 accuracy on eval sets first.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-3">
            {GPU_ECONOMICS_DATA.map((row) => (
              <div key={`${row.model}-${row.interactivity}`} className="py-2 border-b border-slate-100 last:border-b-0">
                <div className="flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-slate-900">{row.model}</span>
                    <span className="text-slate-400 mx-1.5" aria-hidden="true">·</span>
                    <span className="text-slate-500">{row.interactivity}</span>
                  </div>
                  <span className="font-mono font-semibold text-blue-700 tabular-nums">
                    {row.speedupLabel}
                  </span>
                </div>
                <div className="mt-2 space-y-1.5">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="w-16 font-mono text-slate-500 shrink-0">H200</span>
                    <div className="flex-1 h-2.5 bg-slate-100 rounded-xs overflow-hidden">
                      <div
                        className="h-full bg-slate-400"
                        style={{ width: `${(row.h200CostPer1M / 0.85) * 100}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-mono text-slate-700 tabular-nums">
                      ${row.h200CostPer1M.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="w-16 font-mono text-slate-900 font-medium shrink-0">B200 FP4</span>
                    <div className="flex-1 h-2.5 bg-slate-100 rounded-xs overflow-hidden">
                      <div
                        className="h-full bg-blue-600"
                        style={{ width: `${(row.b200CostPer1M / 0.85) * 100}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-mono font-semibold text-blue-700 tabular-nums">
                      ${row.b200CostPer1M.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-slate-200 pt-4 lg:pt-0 lg:pl-5">
            <h3 className="text-xs font-semibold text-slate-900 mb-3">
              Serving Engine Selection Matrix
            </h3>
            <div className="divide-y divide-slate-200">
              {SERVING_ENGINES.map((eng) => (
                <div key={eng.name} className="py-3 first:pt-0">
                  <div className="text-xs font-semibold text-slate-900">{eng.name}</div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{eng.strength}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    <strong className="text-slate-700">Best fit:</strong> {eng.bestFor}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
