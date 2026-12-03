export type AudienceRole = 'SWE' | 'PM / TPM' | 'EM';

export interface DemoSegment {
  id: string;
  timeRange: string;
  durationMin: number;
  phase: 'Theory Walkthrough (0–15m)' | 'Live Hands-On Demo (15–30m)';
  title: string;
  targetTab: 'gateway' | 'evals' | 'capacity' | 'rollout' | 'playbook';
  objective: string;
  liveAction: string;
  keyHook: string;
}

export const DEMO_SEGMENTS: DemoSegment[] = [
  {
    id: 'seg-1',
    timeRange: '00:00 – 03:00',
    durationMin: 3,
    phase: 'Theory Walkthrough (0–15m)',
    title: '01. Scope, Audience & Production Failure Hooks',
    targetTab: 'playbook',
    objective: 'Establish the target audience (Senior SWEs shipping agents to prod) and anchor why naive LLM pipelines break at scale.',
    liveAction: 'Open with 3 real failure numbers: 70% single-trial accuracy collapsing to 2.8% on pass^10, $47k overnight infinite loops, and HTTP 429 retry storms.',
    keyHook: 'LLMOps scores output quality; AgentOps governs multi-step execution, tools, retries, state, and recovery.',
  },
  {
    id: 'seg-2',
    timeRange: '03:00 – 10:00',
    durationMin: 7,
    phase: 'Theory Walkthrough (0–15m)',
    title: '02. Architecture Mental Model & Gateway Control Plane',
    targetTab: 'gateway',
    objective: 'Contrast direct SDK calls against a decoupled AI Gateway + Vendor-Neutral OpenTelemetry gen_ai.* observability stack.',
    liveAction: 'Walk through tiered routing (fast classifier vs frontier synthesis), circuit-breaker failover on 429/5xx, and never failing over on 400 client errors.',
    keyHook: 'Post-2026 observability M&A makes OpenTelemetry gen_ai.* mandatory so you can swap tracing backends with zero code changes.',
  },
  {
    id: 'seg-3',
    timeRange: '10:00 – 15:00',
    durationMin: 5,
    phase: 'Theory Walkthrough (0–15m)',
    title: '03. Interactive Diagnostic Check',
    targetTab: 'capacity',
    objective: 'Surface learner mental models with two concrete systems questions before running live failure replays.',
    liveAction: 'Ask the room: (1) Why does max_tokens=4096 trigger 429s at 15% apparent TPM? (2) Why must token budgets live outside the system prompt?',
    keyHook: 'Upfront max_tokens reservation + quadratic history growth govern real production throughput and unit economics.',
  },
  {
    id: 'seg-4',
    timeRange: '15:00 – 22:00',
    durationMin: 7,
    phase: 'Live Hands-On Demo (15–30m)',
    title: '04. Chaos Failure Replay & Hardening Drill',
    targetTab: 'gateway',
    objective: 'Trigger real fault modes first (Schema Drift silent fabrication & 429 retry storm), then enable hardening switches live and inspect OTel spans.',
    liveAction: 'Run Schema Drift with Strict Schema Guard OFF → highlight green HTTP 200 OK silent fabrication → flip Guard ON → re-run for safe abstention.',
    keyHook: 'An HTTP 200 OK tool span proves structural execution, NOT semantic correctness.',
  },
  {
    id: 'seg-5',
    timeRange: '22:00 – 27:00',
    durationMin: 5,
    phase: 'Live Hands-On Demo (15–30m)',
    title: '05. Dual-Layer Quality Gates, Dual-Mode Delta & Canary Rollback',
    targetTab: 'rollout',
    objective: 'Demonstrate composite immutable release bundles, Required vs Optional CI gates, Telemetry-Only vs Ticket-Context delta, and instant alias rollback.',
    liveAction: 'Inject a prompt regression into Canary 25% → watch eval pass rate drop and CI gate block promotion → click Instant Alias Rollback + Cache-Bust.',
    keyHook: 'Rollback must be a <100ms alias repoint with day-one cache busting — never a 15-minute Docker rebuild.',
  },
  {
    id: 'seg-6',
    timeRange: '27:00 – 30:00',
    durationMin: 3,
    phase: 'Live Hands-On Demo (15–30m)',
    title: '06. Production Tradeoffs, Anti-Patterns & Interview Synthesis',
    targetTab: 'playbook',
    objective: 'Close with crisp engineering judgment ("When NOT to use this") and cross-audience framing for SWE, PM/TPM, and EM stakeholders.',
    liveAction: 'Walk through the 4-point "When Not to Use This" checklist and summarize how these patterns map directly to senior system design interviews.',
    keyHook: 'If a task completes in 1–2 LLM calls without dynamic tools, skip autonomous loops (~3.87x cost overhead for zero accuracy gain).',
  },
];

export interface DiagnosticQuestion {
  id: string;
  prompt: string;
  category: string;
  hint: string;
  answer: string;
  demoTab: 'gateway' | 'evals' | 'capacity' | 'rollout';
}

export const DIAGNOSTIC_QUESTIONS: DiagnosticQuestion[] = [
  {
    id: 'dq-1',
    category: 'Capacity & Rate Limits',
    prompt: 'Why does leaving max_tokens=4096 trigger HTTP 429 throttling when your metrics dashboard only shows 15% TPM utilization?',
    hint: 'Think about how hosted LLM gateways account for output tokens before generation finishes.',
    answer:
      'Hosted providers reserve (input_tokens + max_tokens) against your TPM bucket upfront at request admission time. With 3,500 input tokens and a 400k TPM cap, max_tokens=4096 caps you at 52 req/min even if actual replies are only 400 tokens. Trimming max_tokens to 800 raises effective throughput to 93 req/min (+78.8%) with zero tier upgrade.',
    demoTab: 'capacity',
  },
  {
    id: 'dq-2',
    category: 'Budget & Loop Safety',
    prompt: 'Why should hard token and spend limits never live solely inside the agent system prompt?',
    hint: 'Consider prompt injection, context compaction, and model compliance under error loops.',
    answer:
      'System prompts are soft guidance, not enforcement boundaries. Under repetitive tool errors, context drift, or adversarial input, models ignore step limits and enter quadratic retry loops (like the $47k 11-day runaway loop). Enforce pre-call token ceilings, rate-of-spend breakers, and stuck-loop detection in an external gateway proxy outside the model loop.',
    demoTab: 'gateway',
  },
  {
    id: 'dq-3',
    category: 'Evaluation & Benchmarking',
    prompt: 'An incident-triage agent passes 95% of tests given a resolved ticket ID, but only 58% given raw server & timestamp parameters. What is failing?',
    hint: 'Compare what information is inside a resolved incident ticket vs active outage telemetry.',
    answer:
      'A 37-point Diagnostic Gap reveals the agent is "reading the answer sheet" — extracting human-written root-cause hints and tags from the resolved ticket instead of deriving conclusions from live telemetry. Primary benchmarks must run parameter-based (telemetry-only), using ticket-based runs only as supplementary integration validation.',
    demoTab: 'evals',
  },
  {
    id: 'dq-4',
    category: 'Resilience & Rollback',
    prompt: 'Your team reverted a buggy prompt alias in production, yet 20% of users still receive broken responses for the next hour. Why?',
    hint: 'Trace every layer sitting between the client and the upstream foundation model.',
    answer:
      'Prompt/semantic caches and client-side config caches continue serving cached completions keyed without the bundle version hash. Production rollback requires immutable composite bundles (prompt + model + tool schemas) paired with version-keyed cache busting from day one.',
    demoTab: 'rollout',
  },
];

export interface AudienceFraming {
  role: AudienceRole;
  decisionSurface: string;
  primaryMetrics: string[];
  gatewayFocus: string;
  evalFocus: string;
  costRolloutFocus: string;
  interviewAngle: string;
}

export const AUDIENCE_FRAMINGS: Record<AudienceRole, AudienceFraming> = {
  SWE: {
    role: 'SWE',
    decisionSurface: 'Implementation mechanics, failure boundaries, instrumentation, and deterministic CI.',
    primaryMetrics: ['pass^5 consistency', 'p95 TTFT & E2E latency', 'Effective RPM under TPM reservation', 'Prefix cache hit ratio'],
    gatewayFocus: 'Configure max_retries=0 on SDKs, route 429/5xx through gateway circuit breakers, fail fast on 400, and emit OTel gen_ai.* parent-child spans.',
    evalFocus: 'Separate Required deterministic checks (section-scoped >>> sequences, schema assertions) from Optional LLM-judge drift checks; use persisted telemetry snapshots + rolling edge tests.',
    costRolloutFocus: 'Keep system prompts and tool order immutable across loop turns to hold 74.5% prefix cache savings; bundle prompt+model+tools immutably for <100ms alias rollback.',
    interviewAngle: 'Whiteboard the 4-layer loop + external gateway boundary, derive TPM reservation math on the spot, and explain why HTTP 200 OK does not catch silent fabrications.',
  },
  'PM / TPM': {
    role: 'PM / TPM',
    decisionSurface: 'Release gating, user-experience consistency, containment vs escalation, and feature unit economics.',
    primaryMetrics: ['Containment vs human escalation rate', 'pass^k customer consistency', 'Cost per resolved workflow', 'Shadow/Canary blast radius'],
    gatewayFocus: 'Ensure high-volume user journeys survive provider rate limits and regional outages without silent wrong answers that destroy user trust.',
    evalFocus: 'Translate PRDs into executable definitions of done: Required release blockers vs Optional quality monitors; track whether agents truly diagnose issues without human hints.',
    costRolloutFocus: 'De-risk prompt and model upgrades with Shadow Mode → 5% Canary → 100% staged promotion; monitor unit cost per 10k workflows before scaling traffic.',
    interviewAngle: 'Frame reliability as multi-turn consistency (pass^k), articulate when a 1.5s verification step pays for itself by avoiding costly human escalation, and define clear rollback criteria.',
  },
  EM: {
    role: 'EM',
    decisionSurface: 'Vendor lock-in defense, blast-radius containment, build-vs-buy TCO, and on-call SLO ownership.',
    primaryMetrics: ['Vendor portability (OTel + Gateway)', 'Runaway spend ceiling', 'Cost per 1M output tokens (API vs GPU)', 'MTTR via instant alias rollback'],
    gatewayFocus: 'Eliminate single-vendor dependency via AI gateways and OpenTelemetry gen_ai.* so post-M&A tool churn or provider outages never require rewrites.',
    evalFocus: 'Mandate CI quality gates across dev → main → release branches; pair frozen persisted baseline suites (reproducible floor) with a rolling live suite (production drift detector).',
    costRolloutFocus: 'Enforce external pre-call spend caps for blast-radius control; evaluate hosted APIs vs H200 FP8 / B200 FP4 self-hosted clusters strictly by cost per 1M output tokens.',
    interviewAngle: 'Defend organizational standards: immutable release bundles, least-privilege tool scoping, auditable evaluation reports, and clear on-call playbooks for silent drift.',
  },
};

export interface ServingGpuOption {
  model: string;
  interactivity: string;
  h200CostPer1M: number;
  b200CostPer1M: number;
  speedupLabel: string;
  note: string;
}

export const GPU_ECONOMICS_DATA: ServingGpuOption[] = [
  {
    model: 'DeepSeek R1 671B',
    interactivity: '59 tok/s/user',
    h200CostPer1M: 0.81,
    b200CostPer1M: 0.18,
    speedupLabel: '4.5x lower',
    note: 'FP4 + 180 GB HBM3e eliminates heavy multi-node sharding overhead.',
  },
  {
    model: 'Llama 3.3 70B',
    interactivity: '50 tok/s (FP8 vs FP4)',
    h200CostPer1M: 0.50,
    b200CostPer1M: 0.17,
    speedupLabel: '2.9x lower',
    note: 'Requires eval-set accuracy validation before switching from FP8 to NVFP4.',
  },
  {
    model: 'Open-Weight 120B (High Speed)',
    interactivity: '217 tok/s/user',
    h200CostPer1M: 0.42,
    b200CostPer1M: 0.08,
    speedupLabel: '5.3x lower',
    note: 'High-concurrency KV memory bandwidth (7.7–8 TB/s) dominates economics.',
  },
  {
    model: 'Open-Weight 120B (Batch)',
    interactivity: '112 tok/s/user',
    h200CostPer1M: 0.11,
    b200CostPer1M: 0.03,
    speedupLabel: '3.7x lower',
    note: 'Throughput-oriented tier; H200 remains competitive for smaller 7B–70B FP8 workloads.',
  },
];

export const SERVING_ENGINES = [
  {
    name: 'vLLM (V1 Engine)',
    strength: 'PagedAttention + automatic prefix caching, 400+ architectures, widest hardware support.',
    bestFor: 'General-purpose multi-model fleets and rapid open-weight adoption.',
  },
  {
    name: 'SGLang (RadixAttention)',
    strength: 'Radix-tree KV cache reuse across branching prompts and shared agent prefixes.',
    bestFor: 'Prefix-heavy multi-step agent loops and tree-search rollouts.',
  },
  {
    name: 'TensorRT-LLM',
    strength: 'Peak single-engine NVIDIA throughput with native FP4/FP8 kernel fusion.',
    bestFor: 'Latency-critical, stable production models locked onto NVIDIA Hopper/Blackwell.',
  },
];

export const WHEN_NOT_TO_USE = [
  {
    pattern: 'Multi-Agent Autonomous Loop',
    skipWhen: 'Task is deterministic or finishes in 1–2 LLM calls without dynamic tool branching.',
    why: 'Adds ~3.87x token cost and 1–5s planning latency per step for zero accuracy gain.',
  },
  {
    pattern: 'Progressive Shadow/Canary Delivery',
    skipWhen: 'Single-user internal developer CLI or low-volume prototype (<100 req/day).',
    why: 'Offline regression gates + git version pinning give enough safety without traffic-splitting overhead.',
  },
  {
    pattern: 'Self-Hosted B200 / vLLM Cluster',
    skipWhen: 'Traffic is bursty or below ~20–30% sustained GPU utilization.',
    why: 'Idle GPU burn destroys unit economics compared to hosted token-billed APIs with prefix caching.',
  },
  {
    pattern: 'LLM-as-a-Judge on Every Field',
    skipWhen: 'Checking IDs, timestamps, JSON schemas, or exact state transitions.',
    why: 'Deterministic assertions (regex, ordered >>> sequences, schema checks) are instant, free, and 100% reproducible.',
  },
];

export const CLEAN_AGENT_REPORT_SAMPLE = `## Database Environment
Server: prod-orders-db-01 | Region: us-east | Service Tier: BusinessCritical

## Timeline Analysis
- 10:01:12 UTC — Failover Initiated on primary replica node-04 (health lease timeout)
- 10:02:04 UTC — Replica Deactivation completed after storage I/O stall (1420ms p99)
- 10:03:18 UTC — New Primary Online on node-07; login success recovered to 99.8% for >15m

## Root Cause Summary
Storage I/O saturation triggered a lease timeout on node-04, causing an automatic high-availability failover to node-07.

## Evidence Self-Check
Evidence Citation: QRY-104 returned 42 failover & wait-stat rows — Verified by telemetry.

## Similar Incidents
Matched historical pattern INC-4102 (I/O stall induced HA failover).

## Recommendations
1. Inspect disk queue depth on storage stamp us-east-04.
2. Verify read-scale routing policy before re-enabling node-04.`;

export const REGRESSED_AGENT_REPORT_SAMPLE = `## Database Environment
Server: prod-orders-db-01 | Region: unknown

## Timeline Analysis
- 10:01:12 UTC — Temporary latency spike detected on cluster.

## Root Cause Summary
Likely a transient client network blip; no database failover action required.

## Evidence Self-Check
No telemetry query cited (inferred from ticket title).`;
