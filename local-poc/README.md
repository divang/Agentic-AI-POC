# Local Docker + Free Ollama E2E AgentOps POC

Run the entire Incident Triage Agent stack locally on your machine for **$0 API cost**, while streaming real tokens, latency, and chaos faults live into the **AgentOps Control Plane** dashboard.

## 1. Start the Local Docker Stack
```bash
cd local-poc
docker compose up -d
```

## 2. Pull a Free Local LLM Model (one-time)
```bash
docker exec -it agentops-ollama ollama pull llama3.2:3b
```

## 3. Connect the Dashboard to Your Local Logs
You have **two ways** to stream live logs into **Module 06 (`Live Local POC`)**:

- **Option A — Browser Local Log File Permission (Works even from the hosted URL):**
  1. Open **06. Live Local POC** in the dashboard.
  2. Click **Grant Local Log File Access** and pick `./logs/agentops.jsonl` from your machine.
  3. The browser polls the file every second with your permission—every container appends structured JSONL lines directly to `./logs/agentops.jsonl`.

- **Option B — Run Dashboard Locally (`npm run dev`):**
  1. Set `OLLAMA_BASE_URL=http://localhost:11434` in `.env` and run `npm run dev`.
  2. All Docker containers also POST events to `http://host.docker.internal:3000/api/live/logs`, and clicking **Run Live E2E Incident** calls your local Ollama directly.

## 4. Trigger Real E2E Chaos Runs from Terminal
```bash
# Nominal healthy run
curl -X POST "http://localhost:4102/run?fault=none&hardened=true"

# Schema Drift (Unhardened -> silent fabrication with HTTP 200 OK!)
curl -X POST "http://localhost:4102/run?fault=schema_drift&hardened=false"

# Schema Drift (Hardened -> Strict Schema Guard abstains safely)
curl -X POST "http://localhost:4102/run?fault=schema_drift&hardened=true"

# 429 Rate Limit failover rescue
curl -X POST "http://localhost:4102/run?fault=rate_limit_429&hardened=true"
```
