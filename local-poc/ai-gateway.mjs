import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const PORT = 4100;
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://ollama:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2:3b';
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
  if (req.method !== 'POST' || req.url !== '/v1/chat') {
    res.writeHead(404);
    res.end();
    return;
  }

  let raw = '';
  for await (const chunk of req) raw += chunk;

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid JSON' }));
    return;
  }

  const { traceId = 'local-trace', spanName = 'chat.completion', prompt = '', fault = 'none', hardened = false } = body;

  if ((fault === 'rate_limit_429' || fault === 'outage_503') && !hardened) {
    const code = fault === 'rate_limit_429' ? 429 : 503;
    emitLog({
      traceId,
      component: 'ai-gateway',
      spanName: `gateway.primary_attempt (HTTP ${code})`,
      status: 'ERROR',
      httpCode: code,
      latencyMs: 320,
      promptTokens: 0,
      completionTokens: 0,
      localModel: `ollama/${OLLAMA_MODEL}`,
      message: `Injected HTTP ${code} with circuit breaker disabled — request failed`,
    });
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `Simulated upstream HTTP ${code}` }));
    return;
  }

  if ((fault === 'rate_limit_429' || fault === 'outage_503') && hardened) {
    const code = fault === 'rate_limit_429' ? 429 : 503;
    emitLog({
      traceId,
      component: 'ai-gateway',
      spanName: `gateway.failover_circuit (HTTP ${code})`,
      status: 'FAILOVER',
      httpCode: code,
      latencyMs: 85,
      promptTokens: 0,
      completionTokens: 0,
      localModel: `ollama/${OLLAMA_MODEL}`,
      message: `Primary hit HTTP ${code} — AI Gateway failed over automatically to local Ollama fallback`,
    });
  }

  const started = Date.now();
  try {
    const llmRes = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt,
        stream: false,
        options: { num_predict: 140, temperature: 0.1 },
      }),
    });
    const data = await llmRes.json();
    const latencyMs = Date.now() - started;
    const promptTokens = Number(data.prompt_eval_count || 680);
    const completionTokens = Number(data.eval_count || 96);

    emitLog({
      traceId,
      component: 'local-llm',
      spanName,
      status: 'OK',
      httpCode: 200,
      latencyMs,
      promptTokens,
      completionTokens,
      localModel: `ollama/${OLLAMA_MODEL}`,
      message: String(data.response || '').trim().slice(0, 220),
      attributes: {
        'llm.runtime': 'ollama-docker',
        'local.cost_usd': 0,
        ...(fault === 'schema_drift' && !hardened ? { 'eval.silent_fabrication': true } : {}),
      },
    });

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ text: data.response, promptTokens, completionTokens, latencyMs }));
  } catch (err) {
    emitLog({
      traceId,
      component: 'ai-gateway',
      spanName: 'gateway.ollama_unreachable',
      status: 'ERROR',
      httpCode: 502,
      latencyMs: Date.now() - started,
      promptTokens: 0,
      completionTokens: 0,
      localModel: `ollama/${OLLAMA_MODEL}`,
      message: `Ollama call failed: ${String(err)}`,
    });
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Local Ollama unreachable' }));
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`AI Gateway Proxy listening on :${PORT} -> ${OLLAMA_URL} (${OLLAMA_MODEL})`);
});
