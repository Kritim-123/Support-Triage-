"""
Elastic Agent Builder integration for LLM-powered triage.

Provisions tools + agent in Kibana, then calls the converse API
to triage support tickets using an LLM with search tools.
"""

import json
import re
from urllib.parse import urlparse, urlunparse

import httpx


# ----------------------------------------------------------------
# Kibana URL derivation
# ----------------------------------------------------------------
def derive_kibana_url(es_url: str) -> str:
    """
    Derive the Kibana URL from an Elastic Cloud ES URL.

    Replaces '.es.' with '.kb.' in the hostname.
    Example: https://my-deploy.es.us-central1.gcp.cloud.es.io
           → https://my-deploy.kb.us-central1.gcp.cloud.es.io
    """
    parsed = urlparse(es_url)
    host = parsed.hostname or ""
    if ".es." not in host:
        raise ValueError(
            f"Cannot derive Kibana URL from '{es_url}'. "
            "Expected an Elastic Cloud URL containing '.es.' in the hostname."
        )
    kb_host = host.replace(".es.", ".kb.", 1)
    return urlunparse((parsed.scheme, kb_host, "", "", "", ""))


# ----------------------------------------------------------------
# Headers
# ----------------------------------------------------------------
def _kb_headers(api_key: str) -> dict:
    return {
        "Authorization": f"ApiKey {api_key}",
        "kbn-xsrf": "true",
        "Content-Type": "application/json",
    }


# ----------------------------------------------------------------
# Tool provisioning
# ----------------------------------------------------------------
TOOL_DEFS = [
    {
        "id": "search-kb-docs",
        "type": "index_search",
        "description": "Search the kb_docs index for relevant knowledge base articles",
        "configuration": {
            "pattern": "kb_docs",
        },
    },
    {
        "id": "search-resolutions",
        "type": "index_search",
        "description": "Search the resolutions index for past similar resolutions",
        "configuration": {
            "pattern": "resolutions",
        },
    },
    {
        "id": "search-tickets",
        "type": "index_search",
        "description": "Search the tickets index for potential duplicate tickets",
        "configuration": {
            "pattern": "tickets",
        },
    },
    {
        "id": "lookup-bugs",
        "type": "esql",
        "description": "Look up existing bugs for a given ticket_id",
        "configuration": {
            "query": "FROM bugs | WHERE ticket_id == ?ticketId | SORT created_at DESC | LIMIT 1",
            "params": {
                "ticketId": {
                    "type": "string",
                    "description": "The ticket ID to look up bugs for",
                },
            },
        },
    },
]


def provision_tools(kibana_url: str, api_key: str) -> list[str]:
    """Create the 4 custom tools in Agent Builder (idempotent)."""
    headers = _kb_headers(api_key)
    created_ids = []

    for tool_def in TOOL_DEFS:
        url = f"{kibana_url}/api/agent_builder/tools"
        try:
            resp = httpx.post(url, headers=headers, json=tool_def, timeout=30)
            if resp.status_code == 409:
                created_ids.append(tool_def["id"])
                continue
            # Kibana returns 400 with "already exists" instead of 409
            if resp.status_code == 400 and "already exists" in resp.text:
                created_ids.append(tool_def["id"])
                continue
            resp.raise_for_status()
            body = resp.json()
            created_ids.append(body.get("id", tool_def["id"]))
        except httpx.HTTPStatusError as exc:
            resp_text = exc.response.text
            if exc.response.status_code == 409 or "already exists" in resp_text:
                created_ids.append(tool_def["id"])
            else:
                raise RuntimeError(
                    f"Failed to create tool '{tool_def['id']}': "
                    f"{exc.response.status_code} {resp_text}"
                ) from exc

    return created_ids


# ----------------------------------------------------------------
# Agent provisioning
# ----------------------------------------------------------------
AGENT_INSTRUCTIONS = """\
You are a Support Triage Agent for a software company. When given a support ticket, analyze it and perform triage.

**Your workflow:**
1. Use search-kb-docs to find relevant knowledge base articles
2. Use search-resolutions to find past similar resolutions
3. Use search-tickets to check for duplicate tickets
4. Use lookup-bugs to check if a bug already exists for this ticket
5. Based on all gathered context, classify and triage the ticket

**Classification rules:**
- category: outage | auth_issue | bug | feature_request | unknown
- priority: P0 (critical/outage) | P1 (high/security) | P2 (medium) | P3 (low)
- assigned_team: payments-oncall | auth-oncall | platform-eng | support
- confidence: 0.0-1.0 based on how well evidence supports your classification
- review_required: true if confidence < 0.45

**You MUST end your response with a JSON block in exactly this format:**
```json
{
  "category": "...",
  "priority": "...",
  "assigned_team": "...",
  "confidence": 0.0,
  "review_required": false,
  "suggested_reply": "...",
  "missing_fields": [],
  "duplicate_of": null,
  "bug_severity": null
}
```
"""

AGENT_ID = "support-triage-agent"

RESOLVE_AGENT_INSTRUCTIONS = """\
You are a Support Resolution Agent. When given a support ticket, help the employee resolve it.

**Your workflow:**
1. Use search-kb-docs to find relevant knowledge base articles for the issue
2. Use search-resolutions to find past similar resolutions and their fixes
3. Use search-tickets to find similar tickets and their outcomes
4. Based on all gathered context, propose resolution steps

**You MUST end your response with a JSON block in exactly this format:**
```json
{
  "fix_steps": ["step 1", "step 2"],
  "draft_followup": "Draft message to send to the customer...",
  "clarification_questions": ["question 1"],
  "confidence": 0.0
}
```
"""

RESOLVE_AGENT_ID = "support-resolve-agent"


def provision_agent(kibana_url: str, api_key: str, tool_ids: list[str]) -> str:
    """Create the triage agent in Agent Builder (idempotent)."""
    headers = _kb_headers(api_key)
    url = f"{kibana_url}/api/agent_builder/agents"

    payload = {
        "id": AGENT_ID,
        "name": "Support Triage Agent",
        "description": "Triages support tickets using LLM reasoning with KB, resolution, and duplicate search tools.",
        "configuration": {
            "instructions": AGENT_INSTRUCTIONS,
            "tools": [{"tool_ids": tool_ids}],
        },
    }

    try:
        resp = httpx.post(url, headers=headers, json=payload, timeout=30)
        if resp.status_code == 409:
            return AGENT_ID
        if resp.status_code == 400 and "already exists" in resp.text:
            return AGENT_ID
        resp.raise_for_status()
        body = resp.json()
        return body.get("id", AGENT_ID)
    except httpx.HTTPStatusError as exc:
        resp_text = exc.response.text
        if exc.response.status_code == 409 or "already exists" in resp_text:
            return AGENT_ID
        raise RuntimeError(
            f"Failed to create agent: {exc.response.status_code} {resp_text}"
        ) from exc


def provision_resolve_agent(kibana_url: str, api_key: str, tool_ids: list[str]) -> str:
    """Create the resolve agent in Agent Builder (idempotent)."""
    headers = _kb_headers(api_key)
    url = f"{kibana_url}/api/agent_builder/agents"

    payload = {
        "id": RESOLVE_AGENT_ID,
        "name": "Support Resolve Agent",
        "description": "Helps employees resolve support tickets using KB, resolutions, and similar ticket search.",
        "configuration": {
            "instructions": RESOLVE_AGENT_INSTRUCTIONS,
            "tools": [{"tool_ids": tool_ids}],
        },
    }

    try:
        resp = httpx.post(url, headers=headers, json=payload, timeout=30)
        if resp.status_code == 409:
            return RESOLVE_AGENT_ID
        if resp.status_code == 400 and "already exists" in resp.text:
            return RESOLVE_AGENT_ID
        resp.raise_for_status()
        body = resp.json()
        return body.get("id", RESOLVE_AGENT_ID)
    except httpx.HTTPStatusError as exc:
        resp_text = exc.response.text
        if exc.response.status_code == 409 or "already exists" in resp_text:
            return RESOLVE_AGENT_ID
        raise RuntimeError(
            f"Failed to create resolve agent: {exc.response.status_code} {resp_text}"
        ) from exc


# ----------------------------------------------------------------
# Triage via converse API
# ----------------------------------------------------------------
def _build_prompt(ticket_id: str, ticket_text: str, ticket_metadata: dict) -> str:
    """Build the prompt sent to the agent."""
    meta_lines = "\n".join(f"  {k}: {v}" for k, v in ticket_metadata.items() if v)
    return (
        f"Triage the following support ticket.\n\n"
        f"Ticket ID: {ticket_id}\n"
        f"Metadata:\n{meta_lines}\n\n"
        f"Ticket text:\n{ticket_text}\n\n"
        f"Search for relevant KB articles, past resolutions, potential duplicates, "
        f"and existing bugs, then classify and respond with the JSON block."
    )


def _parse_json_block(message: str) -> dict:
    """Extract the JSON block from the agent's response message."""
    # Try to find ```json ... ``` block first
    match = re.search(r"```json\s*(\{.*?\})\s*```", message, re.DOTALL)
    if match:
        return json.loads(match.group(1))

    # Fallback: find last { ... } block
    matches = list(re.finditer(r"\{[^{}]*\}", message, re.DOTALL))
    if matches:
        return json.loads(matches[-1].group(0))

    raise ValueError("Agent response did not contain a valid JSON block")


_TRIAGE_DEFAULTS = {
    "category": "unknown",
    "priority": "P2",
    "assigned_team": "support",
    "confidence": 0.0,
    "review_required": True,
    "suggested_reply": "",
    "missing_fields": [],
    "duplicate_of": None,
    "bug_severity": None,
}


def run_triage(
    kibana_url: str,
    api_key: str,
    ticket_id: str,
    ticket_text: str,
    ticket_metadata: dict,
) -> dict:
    """
    Call Agent Builder's converse API to triage a ticket.

    Returns a dict with triage fields + a 'reasoning_steps' list.
    """
    headers = _kb_headers(api_key)
    url = f"{kibana_url}/api/agent_builder/converse"

    prompt = _build_prompt(ticket_id, ticket_text, ticket_metadata)

    payload = {
        "agent_id": AGENT_ID,
        "input": prompt,
    }

    resp = httpx.post(url, headers=headers, json=payload, timeout=120)
    resp.raise_for_status()
    body = resp.json()

    # Agent's final answer is at response.message
    response_obj = body.get("response", {})
    message = response_obj.get("message", "") if isinstance(response_obj, dict) else ""
    steps = body.get("steps", [])

    try:
        result = _parse_json_block(message)
    except (ValueError, json.JSONDecodeError):
        # If parsing fails, return defaults with the raw message
        result = {**_TRIAGE_DEFAULTS, "suggested_reply": message}

    # Ensure all expected keys are present
    for key, default in _TRIAGE_DEFAULTS.items():
        result.setdefault(key, default)

    # Attach reasoning for the frontend
    result["reasoning_steps"] = steps
    result["agent_message"] = message

    return result


# ----------------------------------------------------------------
# Resolve Assist via converse API
# ----------------------------------------------------------------
_RESOLVE_DEFAULTS = {
    "fix_steps": [],
    "draft_followup": "",
    "clarification_questions": [],
    "confidence": 0.0,
}


def run_resolve_assist(
    kibana_url: str,
    api_key: str,
    ticket_id: str,
    ticket_text: str,
    ticket_metadata: dict,
) -> dict:
    """
    Call Agent Builder's converse API to get resolution assistance.

    Returns a dict with fix_steps, draft_followup, clarification_questions, confidence.
    """
    headers = _kb_headers(api_key)
    url = f"{kibana_url}/api/agent_builder/converse"

    meta_lines = "\n".join(f"  {k}: {v}" for k, v in ticket_metadata.items() if v)
    prompt = (
        f"Help resolve the following support ticket.\n\n"
        f"Ticket ID: {ticket_id}\n"
        f"Metadata:\n{meta_lines}\n\n"
        f"Ticket text:\n{ticket_text}\n\n"
        f"Search for relevant KB articles, past resolutions, and similar tickets, "
        f"then propose fix steps and a draft follow-up response as JSON."
    )

    payload = {
        "agent_id": RESOLVE_AGENT_ID,
        "input": prompt,
    }

    resp = httpx.post(url, headers=headers, json=payload, timeout=120)
    resp.raise_for_status()
    body = resp.json()

    response_obj = body.get("response", {})
    message = response_obj.get("message", "") if isinstance(response_obj, dict) else ""
    steps = body.get("steps", [])

    try:
        result = _parse_json_block(message)
    except (ValueError, json.JSONDecodeError):
        result = {**_RESOLVE_DEFAULTS, "draft_followup": message}

    for key, default in _RESOLVE_DEFAULTS.items():
        result.setdefault(key, default)

    result["reasoning_steps"] = steps
    result["agent_message"] = message

    return result


# ----------------------------------------------------------------
# Enable Agent Builder via Kibana settings
# ----------------------------------------------------------------
def enable_agent_builder(kibana_url: str, api_key: str) -> dict:
    """
    Enable Agent Builder and provision tools + agent.

    Strategy:
    1. Try the public Kibana settings API to flip the toggle
    2. Whether or not the setting succeeds, attempt to provision
       tools + agent directly (on serverless, AB may already be enabled)
    """
    headers = _kb_headers(api_key)
    setting_ok = False

    # Try both API paths for the settings toggle
    for path in ["/api/kibana/settings", "/internal/kibana/settings"]:
        try:
            url = f"{kibana_url}{path}"
            payload = {"changes": {"agentBuilder:enabled": True}}
            resp = httpx.post(url, headers=headers, json=payload, timeout=30)
            if resp.status_code < 400:
                setting_ok = True
                break
        except Exception:
            continue

    # Regardless of setting result, try to provision directly
    result = setup_agent_builder(kibana_url, api_key)
    result["setting_toggled"] = setting_ok
    return result


# ----------------------------------------------------------------
# Setup orchestrator
# ----------------------------------------------------------------
def setup_agent_builder(kibana_url: str, api_key: str):
    """Provision tools and agents — called once during user setup."""
    tool_ids = provision_tools(kibana_url, api_key)
    agent_id = provision_agent(kibana_url, api_key, tool_ids)
    resolve_agent_id = provision_resolve_agent(kibana_url, api_key, tool_ids)
    return {"tool_ids": tool_ids, "agent_id": agent_id, "resolve_agent_id": resolve_agent_id}
