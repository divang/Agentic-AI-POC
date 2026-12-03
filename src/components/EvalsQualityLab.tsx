import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Scale,
  XCircle,
} from 'lucide-react';
import {
  calculateReliability,
  evaluateQualityGate,
} from '../engine/opsMath';
import {
  CLEAN_AGENT_REPORT_SAMPLE,
  REGRESSED_AGENT_REPORT_SAMPLE,
} from '../data/demoContent';

export const EvalsQualityLab: React.FC = () => {
  // Section 1: pass@k vs pass^k
  const [accuracyPct, setAccuracyPct] = useState<number>(70);
  const [trialsK, setTrialsK] = useState<number>(10);

  const rel = useMemo(
    () => calculateReliability(accuracyPct / 100, trialsK),
    [accuracyPct, trialsK]
  );

  // Section 2: Dual-layer Quality Gate + Dual-Mode Delta
  const [candidateText, setCandidateText] = useState<string>(CLEAN_AGENT_REPORT_SAMPLE);
  const [judgeRootCause, setJudgeRootCause] = useState<number>(4.6);
  const [judgeRemediation, setJudgeRemediation] = useState<number>(4.4);
  const [telemetryOnlyPass, setTelemetryOnlyPass] = useState<number>(92);
  const [ticketContextPass, setTicketContextPass] = useState<number>(96);
  const [observedTrialAcc, setObservedTrialAcc] = useState<number>(96);

  const gateReport = useMemo(
    () =>
      evaluateQualityGate({
        candidateResponse: candidateText,
        judgeScores: {
          rootCauseSemantics: judgeRootCause,
          remediationActionability: judgeRemediation,
        },
        telemetryOnlyPassRate: telemetryOnlyPass,
        ticketContextPassRate: ticketContextPass,
        minPassPow5: 0.8,
        observedPerTrialP: observedTrialAcc / 100,
      }),
    [
      candidateText,
      judgeRootCause,
      judgeRemediation,
      telemetryOnlyPass,
      ticketContextPass,
      observedTrialAcc,
    ]
  );

  // Chart coordinates for pass@k vs pass^k SVG (k = 1..10)
  const chartW = 540;
  const chartH = 220;
  const padL = 44;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const xForK = (k: number) => padL + ((k - 1) / 9) * plotW;
  const yForProb = (prob: number) => padT + (1 - prob) * plotH;

  const passAtPath = rel.curve
    .slice(0, 10)
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${xForK(pt.k).toFixed(1)} ${yForProb(pt.passAtK).toFixed(1)}`)
    .join(' ');

  const passPowPath = rel.curve
    .slice(0, 10)
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${xForK(pt.k).toFixed(1)} ${yForProb(pt.passPowK).toFixed(1)}`)
    .join(' ');

  const applyGateScenario = (scenario: 'passing' | 'regression' | 'cheating') => {
    if (scenario === 'passing') {
      setCandidateText(CLEAN_AGENT_REPORT_SAMPLE);
      setJudgeRootCause(4.6);
      setJudgeRemediation(4.4);
      setTelemetryOnlyPass(92);
      setTicketContextPass(96);
      setObservedTrialAcc(96);
    } else if (scenario === 'regression') {
      setCandidateText(REGRESSED_AGENT_REPORT_SAMPLE);
      setJudgeRootCause(2.1);
      setJudgeRemediation(2.5);
      setTelemetryOnlyPass(64);
      setTicketContextPass(70);
      setObservedTrialAcc(82);
    } else {
      setCandidateText(CLEAN_AGENT_REPORT_SAMPLE);
      setJudgeRootCause(4.5);
      setJudgeRemediation(4.2);
      setTelemetryOnlyPass(58);
      setTicketContextPass(95);
      setObservedTrialAcc(96);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-slate-500">
          Module 02 · Production Evaluation Science, Quality Gates & Dual-Mode Benchmarking
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
          Reliability Math (pass@k vs pass^k) & CI Evaluation Gates
        </h1>
      </div>

      {/* Part 1: pass@k vs pass^k Visualizer */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Single-Trial Accuracy Collapses Across Consecutive Production Runs
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              pass@k measures best-of-k capability; pass^k measures production consistency across k consecutive customer runs.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {[
              { label: '70% Demo', val: 70 },
              { label: '85% Staging', val: 85 },
              { label: '95% Prod', val: 95 },
            ].map((preset) => (
              <button
                key={preset.val}
                type="button"
                onClick={() => {
                  setAccuracyPct(preset.val);
                  setTrialsK(10);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  accuracyPct === preset.val
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Interactive SVG Chart */}
          <div className="lg:col-span-7">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full h-auto"
              role="img"
              aria-label={`Line chart comparing pass at k (${(rel.passAtK * 100).toFixed(1)}%) and pass to the k (${(rel.passPowK * 100).toFixed(1)}%) for ${accuracyPct}% per-trial accuracy`}
            >
              {/* Horizontal Grid Lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((v) => {
                const y = yForProb(v);
                return (
                  <g key={v}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={chartW - padR}
                      y2={y}
                      stroke={v === 0.5 ? '#CBD5E1' : '#F1F5F9'}
                      strokeDasharray={v === 0.5 ? '4 4' : undefined}
                    />
                    <text
                      x={padL - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                      fill="#64748B"
                    >
                      {Math.round(v * 100)}%
                    </text>
                  </g>
                );
              })}

              {/* 50% Consistency Threshold Label */}
              <text
                x={chartW - padR}
                y={yForProb(0.5) - 5}
                textAnchor="end"
                fontSize="9.5"
                fill="#64748B"
              >
                50% consistency floor
              </text>

              {/* X Axis Labels */}
              {[1, 2, 3, 5, 7, 10].map((kVal) => (
                <text
                  key={kVal}
                  x={xForK(kVal)}
                  y={chartH - 10}
                  textAnchor="middle"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                  fill={kVal === trialsK ? '#0F172A' : '#64748B'}
                  fontWeight={kVal === trialsK ? '600' : '400'}
                >
                  k={kVal}
                </text>
              ))}

              {/* Vertical Marker for Active k */}
              <line
                x1={xForK(Math.min(10, trialsK))}
                y1={padT}
                x2={xForK(Math.min(10, trialsK))}
                y2={chartH - padB}
                stroke="#CBD5E1"
                strokeDasharray="3 3"
              />

              {/* pass@k curve (Blue) */}
              <path d={passAtPath} fill="none" stroke="#2563EB" strokeWidth="2.5" />
              {/* pass^k curve (Crimson) */}
              <path d={passPowPath} fill="none" stroke="#DC2626" strokeWidth="2.5" />

              {/* Highlight Active Points */}
              <circle
                cx={xForK(Math.min(10, trialsK))}
                cy={yForProb(rel.passAtK)}
                r="4.5"
                fill="#2563EB"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
              <circle
                cx={xForK(Math.min(10, trialsK))}
                cy={yForProb(rel.passPowK)}
                r="4.5"
                fill="#DC2626"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
            </svg>
            <div className="mt-2 flex items-center gap-6 text-xs text-slate-600 pl-10">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-blue-600 inline-block" />
                pass@k = 1 − (1 − p)^k
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-red-600 inline-block" />
                pass^k = p^k (Production SLA)
              </span>
            </div>
          </div>

          {/* Sliders & Live Readout */}
          <div className="lg:col-span-5 space-y-5">
            <div>
              <div className="flex justify-between text-xs font-medium">
                <label htmlFor="slider-accuracy" className="text-slate-700">
                  Per-Trial Accuracy (p)
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {accuracyPct}%
                </span>
              </div>
              <input
                id="slider-accuracy"
                type="range"
                min={50}
                max={99}
                step={1}
                value={accuracyPct}
                onChange={(e) => setAccuracyPct(Number(e.target.value))}
                className="w-full mt-2"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium">
                <label htmlFor="slider-trials" className="text-slate-700">
                  Consecutive Trials (k)
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  k = {trialsK}
                </span>
              </div>
              <input
                id="slider-trials"
                type="range"
                min={1}
                max={10}
                step={1}
                value={trialsK}
                onChange={(e) => setTrialsK(Number(e.target.value))}
                className="w-full mt-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-200">
              <div>
                <div className="text-[11px] font-medium text-slate-500">
                  pass@{trialsK} (Best-of-N)
                </div>
                <div className="mt-0.5 font-mono text-2xl font-semibold text-blue-700 tabular-nums">
                  {(rel.passAtK * 100).toFixed(1)}%
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  At least 1 of {trialsK} succeeds
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500">
                  pass^{trialsK} (Consistency)
                </div>
                <div
                  className={`mt-0.5 font-mono text-2xl font-semibold tabular-nums ${
                    rel.passPowK >= 0.5 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {(rel.passPowK * 100).toFixed(1)}%
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  All {trialsK} runs flawless
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Part 2: Dual-Layer CI Quality Gate & Dual-Mode Delta Benchmark */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-blue-600" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">
                Dual-Layer CI Quality Gate & Telemetry-Only vs Ticket-Context Delta
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Combines deterministic section checks (ordered &gt;&gt;&gt; sequences) + LLM-as-a-Judge rubrics + Diagnostic Gap detection.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyGateScenario('passing')}
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50 text-slate-700 whitespace-nowrap shrink-0"
            >
              Healthy Release
            </button>
            <button
              type="button"
              onClick={() => applyGateScenario('regression')}
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50 text-slate-700 whitespace-nowrap shrink-0"
            >
              Prompt Regression
            </button>
            <button
              type="button"
              onClick={() => applyGateScenario('cheating')}
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50 text-slate-700 whitespace-nowrap shrink-0"
            >
              Ticket-Hint Cheating
            </button>
          </div>
        </div>

        {/* Gate Verdict Banner */}
        <div
          className={`mt-4 p-4 rounded-md border flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between ${
            gateReport.gateStatus === 'PASS'
              ? 'bg-emerald-50/70 border-emerald-200'
              : 'bg-red-50/80 border-red-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {gateReport.gateStatus === 'PASS' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <XCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div>
              <div className="text-xs font-semibold tracking-wide text-slate-900">
                CI Merge Gate:{' '}
                <span
                  className={
                    gateReport.gateStatus === 'PASS' ? 'text-emerald-700' : 'text-red-700'
                  }
                >
                  {gateReport.gateStatus === 'PASS' ? 'APPROVED FOR PROMOTION' : 'MERGE BLOCKED'}
                </span>
              </div>
              {gateReport.blockReasons.length > 0 ? (
                <p className="mt-0.5 text-xs text-red-800">
                  {gateReport.blockReasons.join(' · ')}
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-emerald-800">
                  All {gateReport.requiredTotal} required assertions passed, pass^5 meets 80% floor, and dual-mode delta is healthy.
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-5 font-mono text-xs tabular-nums shrink-0">
            <div>
              <span className="text-slate-500">Required: </span>
              <strong className="text-slate-900">
                {gateReport.requiredPassed}/{gateReport.requiredTotal}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Optional: </span>
              <strong className="text-slate-900">
                {gateReport.optionalPassed}/{gateReport.optionalTotal}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">pass^5: </span>
              <strong className="text-slate-900">
                {(gateReport.passPow5 * 100).toFixed(1)}%
              </strong>
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Editable Agent Output + Dual-Mode Delta Controls */}
          <div className="lg:col-span-5 space-y-5">
            <div>
              <label
                htmlFor="candidate-report-textarea"
                className="block text-xs font-semibold text-slate-800"
              >
                Candidate Agent Output (live deterministic check target)
              </label>
              <textarea
                id="candidate-report-textarea"
                rows={9}
                value={candidateText}
                onChange={(e) => setCandidateText(e.target.value)}
                className="mt-1.5 w-full font-mono text-[11px] leading-relaxed p-3 bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900">
                  Dual-Mode Benchmark Delta (Anti-Cheating Check)
                </h3>
                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    gateReport.diagnosticGapAlert ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  Delta: {gateReport.dualModeDeltaPct.toFixed(0)} pts
                </span>
              </div>

              <div>
                <div className="flex justify-between text-[11px]">
                  <label htmlFor="slider-telemetry-pass" className="text-slate-600">
                    Telemetry-Only Mode (Primary Benchmark, no ticket hints)
                  </label>
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {telemetryOnlyPass}%
                  </span>
                </div>
                <input
                  id="slider-telemetry-pass"
                  type="range"
                  min={30}
                  max={100}
                  value={telemetryOnlyPass}
                  onChange={(e) => setTelemetryOnlyPass(Number(e.target.value))}
                  className="w-full mt-1"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px]">
                  <label htmlFor="slider-ticket-pass" className="text-slate-600">
                    Ticket-Context Mode (Supplementary, resolved ticket ID)
                  </label>
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {ticketContextPass}%
                  </span>
                </div>
                <input
                  id="slider-ticket-pass"
                  type="range"
                  min={30}
                  max={100}
                  value={ticketContextPass}
                  onChange={(e) => setTicketContextPass(Number(e.target.value))}
                  className="w-full mt-1"
                />
              </div>

              {gateReport.diagnosticGapAlert && (
                <div className="p-2.5 rounded-md bg-amber-50 border border-amber-200 flex items-start gap-2 text-[11px] text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong>Diagnostic Gap Flagged (&gt;15pt delta):</strong> Agent passes with resolved ticket summaries but fails on raw telemetry parameters — it is reading human hints instead of diagnosing.
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right: Assertion Results Table + Rolling vs Persisted Strategy */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-5">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 mb-2">
                Assertion Matrix (Required Blocking vs Optional Drift Tracking)
              </h3>
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                      <th className="py-2 px-3">ID</th>
                      <th className="py-2 px-3">Tier</th>
                      <th className="py-2 px-3">Evaluator & Check</th>
                      <th className="py-2 px-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {gateReport.checks.map((chk) => (
                      <tr key={chk.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono font-medium text-slate-700">
                          {chk.id}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                          {chk.tier === 'required' ? 'Required' : 'Optional'}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{chk.label}</div>
                          <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                            {chk.evaluator} · {chk.detail}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono font-semibold">
                          {chk.passed ? (
                            <span className="text-emerald-700">PASS</span>
                          ) : chk.tier === 'required' ? (
                            <span className="text-red-700">FAIL (BLOCK)</span>
                          ) : (
                            <span className="text-amber-700">DRIFT WARN</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Test Data Strategy Comparison */}
            <div className="pt-4 border-t border-slate-200">
              <div className="flex items-center gap-1.5 mb-2">
                <Database className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <h3 className="text-xs font-semibold text-slate-900">
                  Production Eval Data Lifecycle: Persisted Baselines + Rolling Edge
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                  <div className="font-semibold text-slate-900">
                    Persisted Snapshots (Regression Floor)
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    Telemetry tables snapshotted into a dedicated test cluster with ±2h window buffering. Reproducible forever; zero retention expiry.
                  </p>
                </div>
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                  <div className="font-semibold text-slate-900">
                    Rolling Live Suite (Drift Detector)
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    Continuously refreshed recent incidents querying live production telemetry. Catches schema changes and new failure patterns frozen snapshots miss.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
