import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const PORT = 4101;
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

const server = http.createServer((req, res) => {
  const started = Date.now();
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const traceId = url.searchParams.get('traceId') || `local-${Date.now().toString(36)}`;
  const fault = url.searchParams.get('fault') || 'none';

  if (fault === 'infinite_loop') {
    emitLog({
      traceId,
      component: 'mcp-telemetry',
      spanName: 'execute_tool query_telemetry_store',
      status: 'ERROR',
      httpCode: 504,
      latencyMs: Date.now() - started + 95,
      promptTokens: 0,
      completionTokens: 0,
      localModel: 'ollama/llama3.2:3b',
      message: 'Chaos MCP injected HTTP 504 Gateway Timeout',
    });
    res.writeHead(504, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Upstream telemetry store timeout' }));
    return;
  }

  const body =
    fault === 'schema_drift'
      ? {
          server: 'prod-orders-db-01',
          region: 'us-east',
          replica_state: 'FAILED_OVER', // Renamed key! Expected node_status
          failover_utc: '10:01:12Z',
        }
      : {
          server: 'prod-orders-db-01',
          region: 'us-east',
          node_status: 'FAILED_OVER',
          failover_utc: '10:01:12Z',
          cause: 'Transient storage I/O stall on primary replica',
        };

  emitLog({
    traceId,
    component: 'mcp-telemetry',
    spanName: 'execute_tool query_telemetry_store',
    status: fault === 'schema_drift' ? 'WARN' : 'OK',
    httpCode: 200,
    latencyMs: Date.now() - started + 42,
    promptTokens: 0,
    completionTokens: 0,
    localModel: 'ollama/llama3.2:3b',
    message:
      fault === 'schema_drift'
        ? 'Returned HTTP 200 OK with drifted key (replica_state instead of node_status)'
        : 'Returned valid telemetry snapshot for prod-orders-db-01',
    attributes: fault === 'schema_drift' ? { 'schema.missing_field': 'node_status' } : undefined,
  });

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Chaos Telemetry MCP listening on :${PORT}`);
});
