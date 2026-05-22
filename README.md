# Support Triage + Auto Resolution Agent

Multi-step AI support operations app adapted for the "Building Agents for Real-World Challenges" hackathon.

Selected track: **Elastic**.

This project automates ticket intake, triage, review, assignment, and resolution support using:
- Elasticsearch as the retrieval + analytics layer
- Elastic Agent Builder tools exposed through the Elastic MCP server
- Google Cloud Agent Builder / Gemini as the hackathon agent brain
- FastAPI backend for workflow orchestration
- React frontend for role-based operations
- Slack slash command integration for in-channel triage

## What Problem This Solves

Support teams lose time on repetitive steps: classifying tickets, finding context, assigning owners, drafting replies, and closing outcomes consistently.

This app reduces that overhead by combining retrieval + reasoning + workflow actions:
- Triage with context from KB docs, historical resolutions, and similar tickets
- Human-in-the-loop review for low-confidence decisions
- Queue-based execution for employees with AI resolution assistance
- Outcome tracking for solved/escalated/no-answer states

## Core Features

### 1. Role-based workflow
- `admin`: import data, run triage, review/approve/reject, assign/escalate
- `employee`: work ticket queue, run resolve assist, mark outcomes

### 2. Multi-step triage agent
- Searches knowledge base (`kb_docs`)
- Searches prior resolutions (`resolutions`)
- Searches similar tickets (`tickets`)
- Classifies category, priority, team, confidence, review requirement
- Suggests customer reply and missing info fields

### 3. Resolve Assist
- Generates fix steps
- Pulls relevant KB and historical matches
- Surfaces similar ticket outcomes
- Drafts follow-up message
- Supports final outcome marking

### 4. Human review + action pipeline
- Low-confidence triage goes to `needs_review`
- Admin can approve/reject/escalate
- Assignment transitions tickets to `in_progress`
- Final outcome updates (`solved`, `escalated`, `no_answer`)

### 5. Slack integration
- `/triage` command triggers asynchronous triage
- Signature validation is configured per Slack-mode account via signup (`slack_signing_secret`)
- Results are posted back to channel via bot token

## Tech Stack

- Backend: FastAPI, Elasticsearch Python client, httpx, SQLite
- Frontend: React + Vite
- Data: Elasticsearch indices with semantic search fields
- Agent Layer: Google Cloud Agent Builder / Gemini connected to Elastic Agent Builder MCP
- Partner MCP: Elastic Agent Builder MCP endpoint at `{KIBANA_URL}/api/agent_builder/mcp`

## Project Structure

```text
backend/
  main.py            # API routes + workflow orchestration + Slack endpoint
  agent_builder.py   # Agent Builder setup + converse execution
  agent.py           # Local fallback triage/resolve logic
  elastic_client.py  # ES client + index definitions + semantic search helpers
  database.py        # Encrypted local user/session store
  ingest.py          # Bulk upsert logic
  mcp_config.py      # Elastic MCP URL/config + hackathon manifest helpers

frontend/
  src/pages/
    SetupPage.jsx        # onboarding (web/slack mode)
    DashboardPage.jsx
    BulkImportPage.jsx
    RunTriagePage.jsx
    ReviewPage.jsx
    MyTicketsPage.jsx
    ResolveAssistPage.jsx
```

## Prerequisites

- Python 3.11+
- Node.js 18+
- Elasticsearch deployment + API key
- (Optional) Slack app with slash command + bot token

## Local Setup

### 1) Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r ../requirements.txt
```

Create `backend/.env` (only if you want env defaults for local testing):

```bash
ELASTIC_URL=https://<your-deployment>.es.<region>.cloud.es.io:443
ELASTIC_CLIENT_API_KEY=<base64-api-key>
```

Run backend:

```bash
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

### 2) Frontend

```bash
cd frontend
npm install
npm run dev -- --host 0.0.0.0 --port 5173
```

Open: `http://localhost:5173`

## App Onboarding

Use the setup page in one of two modes:

### Web mode
- Name, email, role
- Elasticsearch URL + API key

### Slack mode
- Name, email, role
- Elasticsearch URL + API key
- Slack bot token
- Slack signing secret

## Slack Setup

In your Slack app:
1. Create slash command `/triage`
2. Set Request URL to your backend: `https://<your-host>/api/slack/command`
3. Add bot scope `chat:write`
4. Install app to workspace
5. Invite bot to channel

Then in app signup (Slack mode), provide:
- Bot token (`xoxb-...`)
- Signing secret (from Slack app -> Basic Information)

## Example User Flow

1. Admin imports tickets + KB + resolutions
2. Admin runs triage on a ticket
3. Low-confidence tickets enter review queue
4. Admin approves and assigns to employee
5. Employee opens Resolve Assist, applies fix, sends follow-up
6. Employee marks outcome
7. Dashboard reflects updated throughput and status counts

## API Highlights

- `POST /api/auth/setup`
- `GET /api/auth/me`
- `POST /api/import/tickets`
- `POST /api/import/kb_docs`
- `POST /api/import/resolutions`
- `POST /api/triage/run`
- `GET /api/tickets/triaged`
- `POST /api/tickets/{ticket_id}/review`
- `POST /api/tickets/{ticket_id}/assign`
- `POST /api/tickets/{ticket_id}/resolve-assist`
- `POST /api/tickets/{ticket_id}/outcome`
- `GET /api/agent-builder/mcp-config`
- `GET /api/hackathon/manifest`
- `POST /api/slack/command`

## Hackathon Track Implementation

This submission uses the **Elastic** partner bucket.

The partner MCP integration is Elastic Agent Builder MCP:

```text
{KIBANA_URL}/api/agent_builder/mcp
```

Authenticated users can retrieve the generated MCP config from:

```bash
curl -H "Authorization: Bearer $APP_TOKEN" \
  http://localhost:8000/api/agent-builder/mcp-config
```

Judges can inspect the submission manifest at:

```bash
curl -H "Authorization: Bearer $APP_TOKEN" \
  http://localhost:8000/api/hackathon/manifest
```

Google Cloud Agent Builder / Gemini should attach that Elastic MCP server and use the instructions in [GOOGLE_AGENT_BUILDER.md](./GOOGLE_AGENT_BUILDER.md).

## Notes for Hackathon Submission

This project demonstrates:
- Multi-step, tool-using agent workflows
- Retrieval-augmented decision making with Elasticsearch context
- Human review gating for reliability
- Native workflow embedding (web UI + Slack)
- Action execution (assignment/escalation/outcome updates)

## Stats

Track these from Elasticsearch and visualize them in a progress graph/dashboard feature:
- Duplicate rate: percentage of tickets flagged with `duplicate_of`
- Resolution turnaround time: median time from `in_progress` to `solved`
- % auto-triaged without human intervention: `triaged / total` (excluding `needs_review`)

## License

This repository is licensed under the MIT License. See `LICENSE`.
