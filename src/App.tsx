/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  Clock,
  Gauge,
  GitBranch,
  Menu,
  Pause,
  Play,
  RotateCcw,
  Scale,
  Terminal,
  X,
} from 'lucide-react';
import { FaultMode, GatewayHardeningConfig } from './engine/opsMath';
import { GatewayChaosLab } from './components/GatewayChaosLab';
import { EvalsQualityLab } from './components/EvalsQualityLab';
import { CapacityCostLab } from './components/CapacityCostLab';
import { RolloutRollbackLab } from './components/RolloutRollbackLab';
import { PresenterPlaybook } from './components/PresenterPlaybook';
import { LivePocConsole } from './components/LivePocConsole';

type WorkspaceTab = 'gateway' | 'evals' | 'capacity' | 'rollout' | 'playbook' | 'livepoc';

const NAV_ITEMS: {
  id: WorkspaceTab;
  index: string;
  label: string;
  subtitle: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  {
    id: 'gateway',
    index: '01',
    label: 'Gateway & Chaos',
    subtitle: 'Routing, failover & OTel',
    Icon: Activity,
  },
  {
    id: 'evals',
    index: '02',
    label: 'Evals & Quality Gates',
    subtitle: 'pass^k & dual-mode delta',
    Icon: Scale,
  },
  {
    id: 'capacity',
    index: '03',
    label: 'Capacity & Cost Math',
    subtitle: 'TPM reserve & prefix cache',
    Icon: Gauge,
  },
  {
    id: 'rollout',
    index: '04',
    label: 'Canary & Rollback',
    subtitle: 'Bundles & alias repoint',
    Icon: GitBranch,
  },
  {
    id: 'playbook',
    index: '05',
    label: 'Demo Playbook',
    subtitle: '15m / 30m script & Q&A',
    Icon: BookOpen,
  },
  {
    id: 'livepoc',
    index: '06',
    label: 'Live Local POC',
    subtitle: 'Docker, Ollama & live logs',
    Icon: Terminal,
  },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('gateway');
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);

  // Shared Gateway & Chaos state (persisted across tab switches during live demo)
  const [fault, setFault] = useState<FaultMode>('schema_drift');
  const [hardening, setHardening] = useState<GatewayHardeningConfig>({
    crossProviderFailover: false,
    disableSdkRetries: false,
    strictSchemaGuard: false,
    preCallBudgetBreaker: false,
    tieredModelRouting: true,
  });
  const [runCount, setRunCount] = useState<number>(1);

  // Live Presenter Countdown Timer (15m hands-on or 30m full demo)
  const [timerPresetMin, setTimerPresetMin] = useState<15 | 30>(15);
  const [secondsLeft, setSecondsLeft] = useState<number>(15 * 60);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const selectTimerPreset = (mins: 15 | 30) => {
    setTimerPresetMin(mins);
    setTimerRunning(false);
    setSecondsLeft(mins * 60);
  };

  const resetTimer = () => {
    setTimerRunning(false);
    setSecondsLeft(timerPresetMin * 60);
  };

  const formattedTimer = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(
    secondsLeft % 60
  ).padStart(2, '0')}`;

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  const handleNavigate = (tab: WorkspaceTab) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-20">
        <div className="h-14 px-5 flex items-center border-b border-slate-200">
          <span className="text-sm font-semibold tracking-normal text-slate-900 whitespace-nowrap">
            <span className="text-blue-600">AgentOps</span> Control Plane
          </span>
        </div>

        <nav aria-label="Workbench modules" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ id, index, label, subtitle, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNavigate(id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full text-left px-3 py-2.5 rounded-md flex items-start gap-2.5 transition-colors ${
                  active
                    ? 'bg-blue-50 text-blue-900'
                    : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    active ? 'text-blue-600' : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold leading-tight whitespace-nowrap truncate">
                    {index}. {label}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 truncate">{subtitle}</div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Presenter Pacing Timer Widget */}
        <div className="p-4 border-t border-slate-200 bg-slate-50/70">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
              <Clock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              Live Demo Timer
            </span>
            <div className="inline-flex items-center gap-1 text-[11px]">
              <button
                type="button"
                onClick={() => selectTimerPreset(15)}
                className={`px-1.5 py-0.5 rounded-xs font-mono ${
                  timerPresetMin === 15
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-200'
                }`}
              >
                15m
              </button>
              <button
                type="button"
                onClick={() => selectTimerPreset(30)}
                className={`px-1.5 py-0.5 rounded-xs font-mono ${
                  timerPresetMin === 30
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-200'
                }`}
              >
                30m
              </button>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between">
            <span
              className={`font-mono text-2xl font-semibold tabular-nums ${
                secondsLeft < 180 ? 'text-red-700' : 'text-slate-900'
              }`}
              data-testid="demo-timer-readout"
            >
              {formattedTimer}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setTimerRunning((r) => !r)}
                aria-label={timerRunning ? 'Pause demo timer' : 'Start demo timer'}
                className="p-1.5 rounded-md bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 transition-colors"
              >
                {timerRunning ? (
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={resetTimer}
                aria-label="Reset demo timer"
                className="p-1.5 rounded-md bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-slate-200 z-50">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="text-sm font-bold text-slate-900">AgentOps Control Plane</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Mobile workbench modules" className="p-3 space-y-1 flex-1 overflow-y-auto">
              {NAV_ITEMS.map(({ id, index, label, subtitle, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleNavigate(id)}
                    className={`w-full text-left px-3 py-2.5 rounded-md flex items-start gap-2.5 ${
                      active ? 'bg-blue-50 text-blue-900' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        active ? 'text-blue-600' : 'text-slate-400'
                      }`}
                    />
                    <div>
                      <div className="text-xs font-semibold">
                        {index}. {label}
                      </div>
                      <div className="text-[11px] text-slate-500">{subtitle}</div>
                    </div>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Clean Top Header Bar */}
        <header className="sticky top-0 z-10 h-14 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0 truncate">
              <span className="font-semibold text-slate-900 lg:hidden whitespace-nowrap">
                AgentOps
              </span>
              <span className="hidden lg:inline whitespace-nowrap">
                LLMOps &amp; AgentOps Live Demo
              </span>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 truncate">
                {currentNav.index}. {currentNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate(activeTab === 'playbook' ? 'gateway' : 'playbook')}
              className="px-3 sm:px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {activeTab === 'playbook' ? (
                'Open Live Labs'
              ) : (
                <>
                  <span className="hidden sm:inline">15m </span>Demo Script
                </>
              )}
            </button>
          </div>
        </header>

        {/* Active Module Workspace */}
        <main className="flex-1 px-4 sm:px-8 py-6 max-w-6xl w-full mx-auto">
          {activeTab === 'gateway' && (
            <GatewayChaosLab
              fault={fault}
              onFaultChange={setFault}
              hardening={hardening}
              onHardeningChange={setHardening}
              runCount={runCount}
              onRunTrace={() => setRunCount((c) => c + 1)}
            />
          )}
          {activeTab === 'evals' && <EvalsQualityLab />}
          {activeTab === 'capacity' && <CapacityCostLab />}
          {activeTab === 'rollout' && <RolloutRollbackLab />}
          {activeTab === 'playbook' && <PresenterPlaybook onNavigate={handleNavigate} />}
          {activeTab === 'livepoc' && <LivePocConsole />}
        </main>
      </div>
    </div>
  );
}
