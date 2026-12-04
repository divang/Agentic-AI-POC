# n8n Low-Code AgentOps Demo (15-Minute Hands-On Guide)

This folder contains an **import-ready n8n workflow** (`agentops-triage-workflow.json`) designed for beginners learning **LLMOps & AgentOps**. It runs out of the box with **\$0 cost and zero API keys required**, while letting you swap in real OpenAI, Gemini, or local Ollama nodes in 1 click.

---

## 1. Launch n8n Locally (Pick One)

### Option A — One-line with `npx` (Node.js)
```bash
npx n8n
```

### Option B — One-line with Docker
```bash
docker run -it --rm --name n8n -p 5678:5678 n8nio/n8n
```

Then open **http://localhost:5678** in your browser.

---

## 2. Import the Demo Workflow (10 Seconds)
1. In n8n, click **+ Create Workflow** (or open a new canvas).
2. Click the **`...` menu** (top-right) → **Import from File...**
3. Select `n8n-demo/agentops-triage-workflow.json`.
4. You'll immediately see all **5 AgentOps pillars** laid out visually on the canvas with sticky notes!

---

## 3. Live 15-Minute Demo Script (4 Clicks)

Open **`1. Demo Control Input`** and run these 4 scenarios one by one by clicking **Test workflow**:

| Step | `scenario` | `guardrail_enabled` | What Learners See |
|---|---|---|---|
| **1. Happy Path** | `happy_path` | `true` | Fast Tier-1 classifier → Order DB found → Grounded reply → Logged in **Node 6** (`\$0.0039`). |
| **2. Break It (Hallucination)** | `missing_data` | `false` | Order DB returns HTTP 200 OK with missing `order_status` → AI **fabricates a fake delivery date!** (`SILENT_HALLUCINATION`). |
| **3. Fix It (Guardrail)** | `missing_data` | `true` | **Node 4 (IF Guardrail)** catches the missing field → routes cleanly to **Node 5C (Safe Human Escalation)** with `0%` guessing and `\$0.0001` cost! |
| **4. Automatic Fallback** | `primary_api_down` | `true` | **Node 5A (Primary LLM)** throws a `429 Rate Limit` error → n8n's **Error Output** automatically rescues the customer via **Node 5B (Fallback Backup LLM)**! |

---

## 4. Optional Upgrades to Mention Live
- **Connect Real LLMs:** Swap **Node 2** or **Node 5A/5B** with n8n's built-in **OpenAI**, **Google Gemini**, or **Ollama** Chat Model nodes.
- **Stop Runaway Loops:** When using n8n's **AI Agent** node, open **Options → Max Iterations** and set it to `3`.
- **Save Traces Permanently:** Add a **Google Sheets** or **Airtable** node right after **Node 6 (`Observability Log`)** so non-engineers can track every run's latency and cost.
