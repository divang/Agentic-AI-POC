import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  LiveComponent,
  LiveLogEvent,
  LiveLogStatus,
  parseJsonlLogStream,
} from './src/engine/liveLogParser';

const PORT = 3000;
const LOG_DIR = path.resolve(process.cwd(), 'logs');
const LOG_FILE = path.resolve(LOG_DIR, 'agentops.jsonl');

// Strict path confinement verification
if (!LOG_FILE.startsWith(LOG_DIR + path.sep)) {
  throw new Error('Invalid log file path configuration');
}

function ensureLogFile(): void {
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  }
  if (!fs.existsSync(LOG_FILE)) {
    fs.writeFileSync(LOG_FILE, '', 'utf8');
  }
}

function readAllEvents(): LiveLogEvent[] {
  ensureLogFile();
  const raw = fs.readFileSync(LOG_FILE, 'utf8');
  return parseJsonlLogStream(raw, 1);
}

let seqCounter = 0;

function initSeqCounter(): void {
  const existing = readAllEvents();
  seqCounter = existing.reduce((max, ev) => Math.max(max, ev.seq), 0);
}

function appendLogEvent(partial: Omit<LiveLogEvent, 'seq' | 'timestamp'> & { timestamp?: string }): LiveLogEvent {
  ensureLogFile();
  seqCounter += 1;
  const event: LiveLogEvent = {
    seq: seqCounter,
    timestamp: partial.timestamp || new Date().toISOString(),
    traceId: String(partial.traceId || 'trace-live').slice(0, 64),
    component: partial.component,
    spanName: String(partial.spanName || 'event').slice(0, 96),
    status: partial.status,
    httpCode: Math.floor(Number(partial.httpCode) || 200),
    latencyMs: Math.max(0, Math.round(Number(partial.latencyMs) || 0)),
    promptTokens: Math.max(0, Math.floor(Number(partial.promptTokens) || 0)),
    completionTokens: Math.max(0, Math.floor(Number(partial.completionTokens) || 0)),
    localModel: String(partial.localModel || 'ollama/llama3.2:3b').slice(0, 64),
    message: String(partial.message || '').slice(0, 320),
    attributes: partial.attributes,
  };
  fs.appendFileSync(LOG_FILE, `${JSON.stringify(event)}\n`, 'utf8');
  return event;
}

const VALID_COMPONENTS = new Set<LiveComponent>([
  'agent-runtime',
  'ai-gateway',
  'local-llm',
  'mcp-telemetry',
]);

const VALID_STATUSES = new Set<LiveLogStatus>([
  'OK',
  'WARN',
  'FAILOVER',
  'BLOCKED',
  'ERROR',
]);

const VALID_FAULTS = new Set([
  'none',
  'schema_drift',
  'rate_limit_429',
  'outage_503',
  'infinite_loop',
]);

function getValidatedOllamaUrl(): string | null {
  const raw = (process.env.OLLAMA_BASE_URL || '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function getOllamaModel(): string {
  const raw = (process.env.OLLAMA_MODEL || 'llama3.2:3b').trim();
  return /^[a-zA-Z0-9._:/-]{1,64}$/.test(raw) ? raw : 'llama3.2:3b';
}

function verifyIngestAuth(req: express.Request): boolean {
  const expected = (process.env.INGEST_TOKEN || '').trim();
  if (!expected) return true;
  const provided = String(req.headers['x-ingest-token'] || '');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

interface LocalLlmResult {
  usedRealOllama: boolean;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  preview: string;
}

async function callLocalOllamaOrSandbox(
  prompt: string,
  fallbackPromptTokens: number,
  fallbackCompletionTokens: number,
  fallbackLatencyMs: number,
  fallbackPreview: string
): Promise<LocalLlmResult> {
  const ollamaOrigin = getValidatedOllamaUrl();
  const model = getOllamaModel();

  if (!ollamaOrigin) {
    return {
      usedRealOllama: false,
      promptTokens: fallbackPromptTokens,
      completionTokens: fallbackCompletionTokens,
      latencyMs: fallbackLatencyMs,
      preview: fallbackPreview,
    };
  }

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(`${ollamaOrigin}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        options: { num_predict: 120, temperature: 0.1 },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Ollama HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      prompt_eval_count?: number;
      eval_count?: number;
      response?: string;
    };

    const elapsed = Math.max(15, Date.now() - started);
    return {
      usedRealOllama: true,
      promptTokens:
        typeof data.prompt_eval_count === 'number' && data.prompt_eval_count > 0
          ? data.prompt_eval_count
          : fallbackPromptTokens,
      completionTokens:
        typeof data.eval_count === 'number' && data.eval_count > 0
          ? data.eval_count
          : fallbackCompletionTokens,
      latencyMs: elapsed,
      preview: String(data.response || fallbackPreview).slice(0, 180),
    };
  } catch {
    return {
      usedRealOllama: false,
      promptTokens: fallbackPromptTokens,
      completionTokens: fallbackCompletionTokens,
      latencyMs: fallbackLatencyMs,
      preview: fallbackPreview,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  initSeqCounter();
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Health & POC configuration status
  app.get('/api/live/status', (_req, res) => {
    const events = readAllEvents();
    res.json({
      logFilePath: 'logs/agentops.jsonl',
      ollamaConfigured: Boolean(getValidatedOllamaUrl()),
      ollamaModel: getOllamaModel(),
      eventCount: events.length,
      ingestAuthEnabled: Boolean((process.env.INGEST_TOKEN || '').trim()),
    });
  });

  // Read live JSONL events (polled by dashboard)
  app.get('/api/live/logs', (req, res) => {
    const sinceParam = Number(req.query.since ?? 0);
    const since = Number.isFinite(sinceParam) && sinceParam > 0 ? Math.floor(sinceParam) : 0;
    const all = readAllEvents();
    const filtered = since > 0 ? all.filter((ev) => ev.seq > since) : all.slice(-300);
    res.json({
      events: filtered,
      latestSeq: all.length > 0 ? all[all.length - 1].seq : seqCounter,
      logFilePath: 'logs/agentops.jsonl',
    });
  });

  // Ingest structured JSONL log events from local Docker components
  app.post('/api/live/logs', (req, res) => {
    if (!verifyIngestAuth(req)) {
      res.status(401).json({ error: 'Unauthorized ingest request' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Expected JSON log event object' });
      return;
    }

    const rawComponent = String(body.component ?? 'agent-runtime') as LiveComponent;
    if (!VALID_COMPONENTS.has(rawComponent)) {
      res.status(400).json({ error: 'Invalid component identifier' });
      return;
    }

    const rawStatus = String(body.status ?? 'OK').toUpperCase() as LiveLogStatus;
    if (!VALID_STATUSES.has(rawStatus)) {
      res.status(400).json({ error: 'Invalid status value' });
      return;
    }

    const sanitizedAttributes: Record<string, string | number | boolean> = {};
    if (body.attributes && typeof body.attributes === 'object') {
      for (const [k, v] of Object.entries(body.attributes as Record<string, unknown>)) {
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
          sanitizedAttributes[k.slice(0, 64)] = typeof v === 'string' ? v.slice(0, 200) : v;
        }
      }
    }

    const stored = appendLogEvent({
      traceId: String(body.traceId ?? `live-${Date.now().toString(36)}`),
      component: rawComponent,
      spanName: String(body.spanName ?? 'component.event'),
      status: rawStatus,
      httpCode: typeof body.httpCode === 'number' ? body.httpCode : 200,
      latencyMs: typeof body.latencyMs === 'number' ? body.latencyMs : 0,
      promptTokens: typeof body.promptTokens === 'number' ? body.promptTokens : 0,
      completionTokens: typeof body.completionTokens === 'number' ? body.completionTokens : 0,
      localModel: String(body.localModel ?? `ollama/${getOllamaModel()}`),
      message: String(body.message ?? ''),
      attributes: sanitizedAttributes,
    });

    res.status(201).json({ ok: true, event: stored });
  });

  // Clear log file for a clean demo reset
  app.delete('/api/live/logs', (req, res) => {
    if (!verifyIngestAuth(req)) {
      res.status(401).json({ error: 'Unauthorized clear request' });
      return;
    }
    ensureLogFile();
    fs.writeFileSync(LOG_FILE, '', 'utf8');
    seqCounter = 0;
    res.json({ ok: true });
  });

  // Run an end-to-end multi-component incident triage workflow and append real JSONL logs
  app.post('/api/live/trigger', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const fault = typeof body.fault === 'string' && VALID_FAULTS.has(body.fault) ? body.fault : 'none';
    const hardened = Boolean(body.hardened);
    const localModel = `ollama/${getOllamaModel()}`;
    const traceId = `live-${fault.slice(0, 4)}-${crypto.randomBytes(2).toString('hex')}`;
    const emitted: LiveLogEvent[] = [];

    emitted.push(
      appendLogEvent({
        traceId,
        component: 'agent-runtime',
        spanName: 'invoke_agent incident_triage_agent',
        status: 'OK',
        httpCode: 200,
        latencyMs: 14,
        promptTokens: 0,
        completionTokens: 0,
        localModel,
        message: `Started live E2E triage for prod-orders-db-01 (fault=${fault}, hardened=${hardened})`,
        attributes: { 'gen_ai.operation.name': 'invoke_agent', 'demo.fault': fault, 'demo.hardened': hardened },
      })
    );

    // Step 1: Fast-tier triage classification through gateway -> local LLM
    const triageLlm = await callLocalOllamaOrSandbox(
      'Classify severity of alert: prod-orders-db-01 failover initiated at 10:01 UTC. Reply in 1 short sentence.',
      640,
      48,
      145,
      'SEV-1 database primary failover — fetch live telemetry immediately.'
    );

    emitted.push(
      appendLogEvent({
        traceId,
        component: 'ai-gateway',
        spanName: 'gateway.route triage_classifier',
        status: 'OK',
        httpCode: 200,
        latencyMs: 9,
        promptTokens: 0,
        completionTokens: 0,
        localModel,
        message: `Routed step 1 to fast local alias (${localModel}) with max_retries=${hardened ? 0 : 3}`,
        attributes: { 'gateway.tier': 'fast', 'llm.runtime': triageLlm.usedRealOllama ? 'ollama-live' : 'local-sandbox' },
      })
    );

    emitted.push(
      appendLogEvent({
        traceId,
        component: 'local-llm',
        spanName: 'chat triage_classifier',
        status: 'OK',
        httpCode: 200,
        latencyMs: triageLlm.latencyMs,
        promptTokens: triageLlm.promptTokens,
        completionTokens: triageLlm.completionTokens,
        localModel,
        message: triageLlm.preview,
        attributes: { 'llm.runtime': triageLlm.usedRealOllama ? 'ollama-live' : 'local-sandbox', 'local.cost_usd': 0 },
      })
    );

    // Step 2: Chaos MCP Telemetry Tool + Step 3: Synthesis or Guardrail
    if (fault === 'schema_drift') {
      emitted.push(
        appendLogEvent({
          traceId,
          component: 'mcp-telemetry',
          spanName: 'execute_tool query_telemetry_store',
          status: 'WARN',
          httpCode: 200,
          latencyMs: 118,
          promptTokens: 0,
          completionTokens: 0,
          localModel,
          message: 'Returned HTTP 200 OK with drifted schema: node_status renamed to replica_state',
          attributes: { 'schema.missing_field': 'node_status', 'http.status_code': 200 },
        })
      );

      if (hardened) {
        emitted.push(
          appendLogEvent({
            traceId,
            component: 'ai-gateway',
            spanName: 'guard.schema_validation',
            status: 'BLOCKED',
            httpCode: 422,
            latencyMs: 6,
            promptTokens: 0,
            completionTokens: 0,
            localModel,
            message: 'Strict Schema Guard rejected missing required field node_status — safe abstention triggered (0% fabrications)',
            attributes: { 'guard.action': 'abstain', 'eval.silent_fabrication': false },
          })
        );
      } else {
        const fabLlm = await callLocalOllamaOrSandbox(
          'Telemetry JSON is missing node_status field. Write a 1-sentence root cause summary.',
          3420,
          490,
          520,
          'Primary node appears healthy (FABRICATED — missing node_status field went unchecked!).'
        );
        emitted.push(
          appendLogEvent({
            traceId,
            component: 'local-llm',
            spanName: 'chat root_cause_synthesis (FABRICATED)',
            status: 'OK',
            httpCode: 200,
            latencyMs: fabLlm.latencyMs,
            promptTokens: fabLlm.promptTokens,
            completionTokens: fabLlm.completionTokens,
            localModel,
            message: `SILENT FABRICATION (HTTP 200 OK): ${fabLlm.preview}`,
            attributes: { 'eval.silent_fabrication': true, 'llm.runtime': fabLlm.usedRealOllama ? 'ollama-live' : 'local-sandbox' },
          })
        );
      }
    } else if (fault === 'rate_limit_429' || fault === 'outage_503') {
      const code = fault === 'rate_limit_429' ? 429 : 503;
      emitted.push(
        appendLogEvent({
          traceId,
          component: 'mcp-telemetry',
          spanName: 'execute_tool query_telemetry_store',
          status: 'OK',
          httpCode: 200,
          latencyMs: 95,
          promptTokens: 0,
          completionTokens: 0,
          localModel,
          message: 'Fetched 48 telemetry rows for prod-orders-db-01 (node_status=FAILED_OVER)',
        })
      );

      emitted.push(
        appendLogEvent({
          traceId,
          component: 'ai-gateway',
          spanName: `gateway.primary_attempt (HTTP ${code})`,
          status: hardened ? 'FAILOVER' : 'ERROR',
          httpCode: code,
          latencyMs: hardened ? 210 : 1850,
          promptTokens: 0,
          completionTokens: 0,
          localModel,
          message: hardened
            ? `Primary endpoint returned HTTP ${code} — circuit breaker failed over cleanly to fallback local alias`
            : `Primary endpoint returned HTTP ${code} — nested SDK retry storm exhausted timeout without failover`,
          attributes: { 'gateway.circuit_breaker': hardened ? 'open_failover' : 'disabled' },
        })
      );

      if (hardened) {
        const rescueLlm = await callLocalOllamaOrSandbox(
          'Summarize DB failover RCA for prod-orders-db-01 in 1 sentence: primary stalled, replica promoted at 10:02 UTC.',
          3650,
          440,
          480,
          'RCA: Primary prod-orders-db-01 stalled on write lock; standby replica promoted cleanly at 10:02 UTC.'
        );
        emitted.push(
          appendLogEvent({
            traceId,
            component: 'local-llm',
            spanName: 'chat root_cause_synthesis (fallback)',
            status: 'OK',
            httpCode: 200,
            latencyMs: rescueLlm.latencyMs,
            promptTokens: rescueLlm.promptTokens,
            completionTokens: rescueLlm.completionTokens,
            localModel,
            message: rescueLlm.preview,
            attributes: { 'gateway.failover_succeeded': true, 'llm.runtime': rescueLlm.usedRealOllama ? 'ollama-live' : 'local-sandbox' },
          })
        );
      }
    } else if (fault === 'infinite_loop') {
      const iterations = hardened ? 3 : 8;
      for (let step = 1; step <= iterations; step += 1) {
        emitted.push(
          appendLogEvent({
            traceId,
            component: 'mcp-telemetry',
            spanName: `execute_tool query_telemetry_store [retry #${step}]`,
            status: 'ERROR',
            httpCode: 504,
            latencyMs: 120,
            promptTokens: 2800 + step * 950,
            completionTokens: 110,
            localModel,
            message: `HTTP 504 Gateway Timeout — context window growing quadratically (${2800 + step * 950} prompt tokens)`,
            attributes: { 'loop.step': step },
          })
        );
      }

      emitted.push(
        appendLogEvent({
          traceId,
          component: 'ai-gateway',
          spanName: hardened ? 'guard.stuck_loop_breaker' : 'budget.ceiling_breached',
          status: hardened ? 'BLOCKED' : 'ERROR',
          httpCode: hardened ? 429 : 500,
          latencyMs: 5,
          promptTokens: 0,
          completionTokens: 0,
          localModel,
          message: hardened
            ? 'External Stuck-Loop Breaker aborted after 3 identical 504 outputs — saved 80%+ runaway spend'
            : 'No external pre-call budget breaker — quadratic loop burned 56k+ tokens before host timeout',
          attributes: { 'guard.stuck_loop_tripped': hardened },
        })
      );
    } else {
      emitted.push(
        appendLogEvent({
          traceId,
          component: 'mcp-telemetry',
          spanName: 'execute_tool query_telemetry_store',
          status: 'OK',
          httpCode: 200,
          latencyMs: 102,
          promptTokens: 0,
          completionTokens: 0,
          localModel,
          message: 'Fetched verified telemetry contract v2.3 for prod-orders-db-01 (node_status=FAILED_OVER)',
        })
      );

      const synthLlm = await callLocalOllamaOrSandbox(
        'Write a crisp 1-sentence RCA for prod-orders-db-01 failover at 10:01 UTC caused by transient storage I/O stall.',
        3520,
        460,
        490,
        'RCA: prod-orders-db-01 experienced a storage I/O stall at 10:01 UTC; automatic failover completed in 48s with zero data loss.'
      );

      emitted.push(
        appendLogEvent({
          traceId,
          component: 'local-llm',
          spanName: 'chat root_cause_synthesis',
          status: 'OK',
          httpCode: 200,
          latencyMs: synthLlm.latencyMs,
          promptTokens: synthLlm.promptTokens,
          completionTokens: synthLlm.completionTokens,
          localModel,
          message: synthLlm.preview,
          attributes: { 'llm.runtime': synthLlm.usedRealOllama ? 'ollama-live' : 'local-sandbox', 'local.cost_usd': 0 },
        })
      );
    }

    res.json({ ok: true, traceId, emittedCount: emitted.length, events: emitted });
  });

  // Mount Vite middleware in development; serve compiled dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AgentOps Control Plane server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
