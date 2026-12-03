import React, { useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  ShieldOff,
  Users,
} from 'lucide-react';
import {
  AUDIENCE_FRAMINGS,
  AudienceRole,
  DEMO_SEGMENTS,
  DIAGNOSTIC_QUESTIONS,
  WHEN_NOT_TO_USE,
} from '../data/demoContent';

type WorkspaceTab = 'gateway' | 'evals' | 'capacity' | 'rollout' | 'playbook';

interface PresenterPlaybookProps {
  onNavigate: (tab: WorkspaceTab) => void;
}

export const PresenterPlaybook: React.FC<PresenterPlaybookProps> = ({ onNavigate }) => {
  const [audience, setAudience] = useState<AudienceRole>('SWE');
  const [revealedQuestions, setRevealedQuestions] = useState<Record<string, boolean>>({});
  const [phaseFilter, setPhaseFilter] = useState<'all' | 'theory' | 'hands-on'>('all');

  const framing = AUDIENCE_FRAMINGS[audience];

  const toggleQuestion = (id: string) => {
    setRevealedQuestions((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredSegments = DEMO_SEGMENTS.filter((seg) => {
    if (phaseFilter === 'theory') return seg.phase.startsWith('Theory');
    if (phaseFilter === 'hands-on') return seg.phase.startsWith('Live');
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-slate-500">
          Module 05 · Live 15-Minute / 30-Minute Teaching Script & Cross-Audience Framing
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
          Presenter Playbook, Diagnostic Checks & Tradeoffs
        </h1>
      </div>

      {/* Section 1: Timed 30-Min (15m Theory + 15m Live Demo) Runbook */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-600" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Structured Demo Pacing (15m Theory + 15m Hands-On Walkthrough)
              </h2>
              <p className="text-xs text-slate-500">
                Click any segment action to jump directly into the live interactive simulator.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200">
            {[
              { id: 'all' as const, label: 'Full 30 Min' },
              { id: 'theory' as const, label: 'First 15m Theory' },
              { id: 'hands-on' as const, label: 'Next 15m Live Demo' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPhaseFilter(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                  phaseFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 divide-y divide-slate-200">
          {filteredSegments.map((seg) => (
            <div
              key={seg.id}
              className="py-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between"
            >
              <div className="max-w-3xl">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-blue-700 tabular-nums">
                    {seg.timeRange}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{seg.phase}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{seg.durationMin} min</span>
                </div>
                <h3 className="mt-1 text-sm font-semibold text-slate-900">{seg.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  <strong className="text-slate-800">Action:</strong> {seg.liveAction}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  <strong className="text-slate-700">Core takeaway:</strong> {seg.keyHook}
                </p>
              </div>
              {seg.targetTab !== 'playbook' && (
                <button
                  type="button"
                  onClick={() => onNavigate(seg.targetTab)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 self-start"
                >
                  Open Live Lab
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Cross-Audience Framing Switcher (SWE / PM-TPM / EM) */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Cross-Audience Adaptation Lens
              </h2>
              <p className="text-xs text-slate-500">
                Reframe LLMOps & AgentOps around the exact decision surface of your room.
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Target audience framing"
            className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200"
          >
            {(['SWE', 'PM / TPM', 'EM'] as AudienceRole[]).map((role) => (
              <button
                key={role}
                type="button"
                role="tab"
                aria-selected={audience === role}
                onClick={() => setAudience(role)}
                className={`px-3 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                  audience === role
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {role}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
          <div className="lg:col-span-4 space-y-3">
            <div>
              <div className="text-[11px] font-semibold text-slate-500">Decision Surface</div>
              <p className="mt-1 text-slate-900 font-medium leading-relaxed">
                {framing.decisionSurface}
              </p>
            </div>
            <div className="pt-3 border-t border-slate-200">
              <div className="text-[11px] font-semibold text-slate-500">Primary KPIs Owned</div>
              <ul className="mt-1.5 space-y-1 text-slate-700 list-disc pl-4">
                {framing.primaryMetrics.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4 border-t lg:border-t-0 lg:border-l border-slate-200 pt-4 lg:pt-0 lg:pl-6">
            <div>
              <h3 className="font-semibold text-slate-900">Gateway & Observability Focus</h3>
              <p className="mt-1 leading-relaxed text-slate-600">{framing.gatewayFocus}</p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Evaluation & Gating Focus</h3>
              <p className="mt-1 leading-relaxed text-slate-600">{framing.evalFocus}</p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Cost & Rollout Focus</h3>
              <p className="mt-1 leading-relaxed text-slate-600">{framing.costRolloutFocus}</p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Senior Interview Signal</h3>
              <p className="mt-1 leading-relaxed text-slate-600">{framing.interviewAngle}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Interactive Diagnostic Checks & "When Not to Use This" */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center gap-2 pb-4 border-b border-slate-200">
            <HelpCircle className="w-4 h-4 text-blue-600" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Interactive Room Diagnostic Checks
              </h2>
              <p className="text-xs text-slate-500">
                Pose to learners before running the simulator, then click to reveal the production answer.
              </p>
            </div>
          </div>

          <div className="mt-2 divide-y divide-slate-200">
            {DIAGNOSTIC_QUESTIONS.map((q) => {
              const open = !!revealedQuestions[q.id];
              return (
                <div key={q.id} className="py-3.5">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => toggleQuestion(q.id)}
                    className="w-full text-left flex items-start justify-between gap-3 group"
                  >
                    <div>
                      <div className="text-[11px] font-medium text-slate-500">{q.category}</div>
                      <div className="mt-0.5 text-xs font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                        {q.prompt}
                      </div>
                    </div>
                    {open ? (
                      <ChevronUp className="w-4 h-4 text-slate-400 shrink-0 mt-1" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 mt-1" aria-hidden="true" />
                    )}
                  </button>
                  {open && (
                    <div className="mt-2.5 p-3 rounded-md bg-slate-50 border border-slate-200 text-xs space-y-2">
                      <p className="leading-relaxed text-slate-700">{q.answer}</p>
                      <button
                        type="button"
                        onClick={() => onNavigate(q.demoTab)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                      >
                        Demonstrate live in simulator
                        <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center gap-2 pb-4 border-b border-slate-200">
            <ShieldOff className="w-4 h-4 text-slate-700" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                When Not to Use This (Anti-Patterns)
              </h2>
              <p className="text-xs text-slate-500">
                High-signal senior tradeoff checklist to close your demo cleanly.
              </p>
            </div>
          </div>

          <div className="mt-2 divide-y divide-slate-200 text-xs">
            {WHEN_NOT_TO_USE.map((item) => (
              <div key={item.pattern} className="py-3">
                <div className="font-semibold text-slate-900">{item.pattern}</div>
                <p className="mt-1 text-slate-700">
                  <strong className="text-slate-800">Skip when:</strong> {item.skipWhen}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">{item.why}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
