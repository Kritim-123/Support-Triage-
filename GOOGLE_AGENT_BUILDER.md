# Google Cloud Agent Builder Setup

This project targets the Elastic partner track for the "Building Agents for Real-World Challenges" hackathon.

The hosted app handles ticket intake, Elastic indexing, workflow state, Slack actions, and human review. Google Cloud Agent Builder / Gemini should be configured as the agent brain, with Elastic's Agent Builder MCP server attached as the partner MCP tool source.

## Agent Mission

Build a support operations agent that can:

- Search support KB documents in Elasticsearch
- Search prior resolutions in Elasticsearch
- Search similar tickets for duplicates
- Look up existing bug records
- Classify category, priority, team, confidence, and review requirement
- Draft a customer reply
- Keep humans in control for low-confidence decisions

## Elastic MCP Server

Elastic Agent Builder exposes MCP at:

```text
{KIBANA_URL}/api/agent_builder/mcp
```

For a custom Kibana space:

```text
{KIBANA_URL}/s/{SPACE_NAME}/api/agent_builder/mcp
```

The app derives `KIBANA_URL` from the Elasticsearch URL entered during setup by replacing `.es.` with `.kb.` for Elastic Cloud deployments.

After logging in, call:

```bash
curl -H "Authorization: Bearer $APP_TOKEN" \
  http://localhost:8000/api/agent-builder/mcp-config
```

This returns a judge-friendly MCP client config with the Elastic API key represented as `${ELASTIC_API_KEY}`.

## Agent Builder Instructions

Use these instructions for the Gemini agent:

```text
You are a Support Triage and Resolution Agent for a software company.

Your job is to complete support operations tasks, not only answer questions.

Workflow:
1. Search KB documents for relevant troubleshooting guidance.
2. Search prior resolutions for proven fixes.
3. Search tickets for duplicates or related incidents.
4. Look up existing bug records for the current ticket.
5. Classify the ticket with category, priority, assigned team, confidence, and review requirement.
6. Draft a customer-safe reply.
7. If confidence is low or required evidence is missing, require human review.

Return structured JSON for application handoff:
{
  "category": "outage | auth_issue | bug | feature_request | unknown",
  "priority": "P0 | P1 | P2 | P3",
  "assigned_team": "payments-oncall | auth-oncall | platform-eng | support",
  "confidence": 0.0,
  "review_required": false,
  "suggested_reply": "",
  "missing_fields": [],
  "duplicate_of": null,
  "bug_severity": null
}
```

## Required Elastic Tools

Provision these Elastic Agent Builder tools before connecting the MCP endpoint:

- `search-kb-docs`: search the `kb_docs` index
- `search-resolutions`: search the `resolutions` index
- `search-tickets`: search the `tickets` index
- `lookup-bugs`: ES|QL lookup in the `bugs` index

The backend provisions these tools during `/api/auth/setup` and can retry with `/api/agent-builder/enable`.

## Demo Script

1. Open the hosted app and connect an Elastic deployment.
2. Show `/api/hackathon/manifest` to prove the Elastic track and MCP endpoint.
3. Import example tickets, KB docs, and resolutions.
4. Run triage for a new ticket.
5. Show the agent retrieved evidence, classified the ticket, and either routed it or required review.
6. Approve/assign as admin.
7. Switch to employee flow, run Resolve Assist, and mark the ticket outcome.
8. Show dashboard metrics for duplicate rate, auto-triage rate, and resolution turnaround.

## Sources

- Elastic Agent Builder MCP server: https://www.elastic.co/docs/explore-analyze/ai-features/agent-builder/mcp-server
- Google Gemini Enterprise Agent Platform overview: https://docs.cloud.google.com/gemini-enterprise-agent-platform/overview
