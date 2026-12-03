import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateReliability,
  calculateCapacity,
  calculateLoopTokenEconomics,
  simulateGatewayTrace,
  evaluateSequenceAssertion,
  evaluateQualityGate,
} from './opsMath';

test('calculateReliability matches pass@k vs pass^k divergence math', () => {
  const res70 = calculateReliability(0.7, 10);
  assert.ok(Math.abs(res70.passAtK - 0.999994) < 0.001);
  assert.ok(Math.abs(res70.passPowK - 0.028247) < 0.001);

  const res95 = calculateReliability(0.95, 10);
  assert.ok(Math.abs(res95.passPowK - 0.598736) < 0.001);
});

test('calculateCapacity verifies max_tokens upfront TPM reservation gain (+78.8%)', () => {
  const untrimmed = calculateCapacity({
    rpmLimit: 500,
    tpmLimit: 400_000,
    avgInputTokens: 3500,
    maxTokensReserve: 4096,
    actualOutputTokens: 400,
  });
  assert.equal(untrimmed.effectiveRpm, 52);
  assert.equal(untrimmed.bindingLimit, 'TPM');

  const tuned = calculateCapacity({
    rpmLimit: 500,
    tpmLimit: 400_000,
    avgInputTokens: 3500,
    maxTokensReserve: 800,
    actualOutputTokens: 400,
  });
  assert.equal(tuned.effectiveRpm, 93);
  assert.ok(Math.abs(tuned.capacityGainPct - 78.846) < 0.2);
});

test('calculateLoopTokenEconomics verifies 20-step quadratic growth and 74.5% prefix cache savings', () => {
  const cached = calculateLoopTokenEconomics({
    steps: 20,
    baseSystemTokens: 4000,
    appendedPerStep: 800,
    outputPerStep: 250,
    prefixCacheEnabled: true,
    cacheBrokenAtStep: null,
  });
  assert.equal(cached.totalInputTokens, 232_000);
  assert.equal(cached.totalOutputTokens, 5_000);
  assert.ok(Math.abs(cached.inputToOutputRatio - 46.4) < 0.05);
  assert.ok(Math.abs(cached.uncachedCostPer10kRuns - 7710) < 1);
  assert.ok(Math.abs(cached.effectiveCostPer10kRuns - 1964.4) < 1);
  assert.ok(Math.abs(cached.savingsPct - 74.5) < 0.2);

  const broken = calculateLoopTokenEconomics({
    steps: 20,
    baseSystemTokens: 4000,
    appendedPerStep: 800,
    outputPerStep: 250,
    prefixCacheEnabled: true,
    cacheBrokenAtStep: 12,
  });
  assert.ok(broken.effectiveCostPer10kRuns > cached.effectiveCostPer10kRuns);
});

test('simulateGatewayTrace distinguishes unhardened failures from hardened recovery', () => {
  const unhardenedDrift = simulateGatewayTrace('schema_drift', {
    crossProviderFailover: false,
    disableSdkRetries: false,
    strictSchemaGuard: false,
    preCallBudgetBreaker: false,
    tieredModelRouting: true,
  });
  assert.equal(unhardenedDrift.outcome, 'SILENT_FABRICATION');
  assert.equal(unhardenedDrift.silentFabricationDetected, true);

  const hardenedDrift = simulateGatewayTrace('schema_drift', {
    crossProviderFailover: true,
    disableSdkRetries: true,
    strictSchemaGuard: true,
    preCallBudgetBreaker: true,
    tieredModelRouting: true,
  });
  assert.equal(hardenedDrift.outcome, 'SAFE_ABSTENTION');
  assert.equal(hardenedDrift.silentFabricationDetected, false);

  const client400 = simulateGatewayTrace('client_400', {
    crossProviderFailover: true,
    disableSdkRetries: true,
    strictSchemaGuard: true,
    preCallBudgetBreaker: true,
    tieredModelRouting: true,
  });
  assert.equal(client400.outcome, 'SAFE_ABSTENTION');
  assert.equal(client400.spans[1].httpCode, 400);

  const runaway = simulateGatewayTrace('infinite_loop', {
    crossProviderFailover: true,
    disableSdkRetries: true,
    strictSchemaGuard: true,
    preCallBudgetBreaker: false,
    tieredModelRouting: true,
  });
  assert.equal(runaway.outcome, 'BUDGET_BREACHED');

  const contained = simulateGatewayTrace('infinite_loop', {
    crossProviderFailover: true,
    disableSdkRetries: true,
    strictSchemaGuard: true,
    preCallBudgetBreaker: true,
    tieredModelRouting: true,
  });
  assert.equal(contained.outcome, 'SAFE_ABSTENTION');
  assert.ok(contained.totalTokens < runaway.totalTokens * 0.15);
});

test('evaluateSequenceAssertion enforces ordered >>> matching case-insensitively', () => {
  const sample = 'Database Environment: prod-orders-db-01 located in Region: us-east.';
  assert.equal(
    evaluateSequenceAssertion(sample, 'Database Environment >>> prod-orders-db-01 >>> Region: us-east'),
    true
  );
  assert.equal(
    evaluateSequenceAssertion(sample, 'Region: us-east >>> prod-orders-db-01'),
    false
  );
});

test('evaluateQualityGate blocks merges on failed required assertions or large dual-mode diagnostic gap', () => {
  const goodReport = `
## Database Environment
Server: prod-orders-db-01 | Region: us-east
## Timeline Analysis
10:01 Failover Initiated -> 10:02 Replica Deactivation -> 10:03 New Primary Online
## Evidence Self-Check
Evidence Citation: QRY-104 returned 42 rows (Verified by telemetry)
## Similar Incidents
Matched INC-4102
  `;
  const passGate = evaluateQualityGate({
    candidateResponse: goodReport,
    judgeScores: { rootCauseSemantics: 4.6, remediationActionability: 4.5 },
    telemetryOnlyPassRate: 92,
    ticketContextPassRate: 96,
    minPassPow5: 0.8,
    observedPerTrialP: 0.97,
  });
  assert.equal(passGate.gateStatus, 'PASS');
  assert.equal(passGate.diagnosticGapAlert, false);

  const cheatingGate = evaluateQualityGate({
    candidateResponse: goodReport,
    judgeScores: { rootCauseSemantics: 4.6, remediationActionability: 4.5 },
    telemetryOnlyPassRate: 58,
    ticketContextPassRate: 95,
    minPassPow5: 0.8,
    observedPerTrialP: 0.97,
  });
  assert.equal(cheatingGate.gateStatus, 'BLOCKED');
  assert.equal(cheatingGate.diagnosticGapAlert, true);
  assert.equal(cheatingGate.dualModeDeltaPct, 37);
});
