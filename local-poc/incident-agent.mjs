import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const PORT = 4102;
const GATEWAY_URL = process.env.GATEWAY_URL || 'http://ai-gateway:4100';
const MCP_URL = process.env.MCP_URL || 'http://chaos-telemetry-mcp:4101';
const LOG_FILE = process.env.LOG_FILE || '/logs/agentops.jsonl';
const DASHBOARD_URL = process.env.DASHBOARD_INGEST_URL || '';

function emitLog(event) {
  const payload = { timestamp: new Date().toISOString(), ...event };
  try {
    fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
    fs.appendFileSync(LOG_FILE, `${JSON.stringify(payload)}\n`, 'utf8');
  } catch {
    // Best-effort local file write
  }
  if (DASHBOARD_URL) {
    fetch(DASHBOARD_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => {});
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  if (url.pathname !== '/run') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ready', usage: 'POST /run?fault=none|schema_drift|rate_limit_429&hardened=true|false' }));
    return;
  }

  const fault = url.searchParams.get('fault') || 'none';
  const hardened = url.searchParams.get('hardened') === 'true';
  const traceId = `docker-${fault.slice(0, 4)}-${crypto.randomBytes(2).toString('hex')}`;

  emitLog({
    traceId,
    component: 'agent-runtime',
    spanName: 'invoke_agent incident_triage_agent',
    status: 'OK',
    httpCode: 200,
    latencyMs: 8,
    promptTokens: 0,
    completionTokens: 0,
    localModel: 'ollama/llama3.2:3b',
    message: `Triggered Docker E2E triage for prod-orders-db-01 (fault=${fault}, hardened=${hardened})`,
  });

  // 1) Triage classification via AI Gateway -> Ollama
  await fetch(`${GATEWAY_URL}/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      traceId,
      spanName: 'chat triage_classifier',
      prompt: 'Alert: prod-orders-db-01 failover started at 10:01 UTC. Classify severity in 1 short sentence.',
      fault: 'none',
      hardened,
    }),
  });

  // 2) Telemetry fetch via Chaos MCP Tool
  const mcpRes = await fetch(`${MCP_URL}/telemetry?traceId=${encodeURIComponent(traceId)}&fault=${encodeURIComponent(fault)}`);
  const telemetry = await mcpRes.json();

  // Strict Schema Guard check
  if (hardened && !telemetry.node_status) {
    emitLog({
      traceId,
      component: 'ai-gateway',
      spanName: 'guard.schema_validation',
      status: 'BLOCKED',
      httpCode: 422,
      latencyMs: 4,
      promptTokens: 0,
      completionTokens: 0,
      localModel: 'ollama/llama3.2:3b',
      message: 'Strict Schema Guard blocked drifted telemetry missing node_status — safe abstention',
    });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ traceId, outcome: 'SAFE_ABSTENTION', telemetry }));
    return;
  }

  // 3) Root cause synthesis via AI Gateway -> Ollama
  const synthRes = await fetch(`${GATEWAY_URL}/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      traceId,
      spanName: 'chat root_cause_synthesis',
      prompt: `Write a 2-sentence Root Cause Analysis for this telemetry JSON: ${JSON.stringify(telemetry)}`,
      fault,
      hardened,
    }),
  });
  const synth = await synthRes.json();

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ traceId, outcome: synthRes.ok ? 'COMPLETED' : 'FAILED', synth }));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Incident Triage Agent listening on :${PORT}`);
});
