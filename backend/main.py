from fastapi import FastAPI, HTTPException, Request, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from typing import List, Literal
import uuid
from datetime import datetime, timezone, timedelta
from statistics import median
from pydantic import BaseModel
import hmac
import hashlib
from urllib.parse import parse_qs
from elastic_client import get_client, ensure_indices
from schemas import TicketIn, KBDocIn, ResolutionIn, TicketCreate, AssignRequest, OutcomeRequest
from ingest import bulk_upsert
from agent import (
    triage_ticket,
    get_ticket,
    update_ticket,
    log_action,
    maybe_create_bug,
    bug_exists_for_ticket,
    get_bug_id_for_ticket,
    resolve_assist,
)
from agent_builder import derive_kibana_url, setup_agent_builder, enable_agent_builder, run_triage as ab_run_triage, run_resolve_assist as ab_run_resolve
from mcp_config import build_elastic_mcp_client_config, build_elastic_mcp_url, build_agent_builder_submission_manifest
from database import (
    init_db,
    upsert_user,
    create_session,
    get_user_by_session,
    delete_session,
    get_slack_enabled_users,
)
from auth import get_current_user, get_es_client, require_admin, require_employee

app = FastAPI(title="Support Triage Data API")

# Allow React dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup():
    init_db()


# ------------------------------------------------------------
# Auth endpoints
# ------------------------------------------------------------
class SetupRequest(BaseModel):
    name: str
    email: str
    role: Literal["admin", "employee"] = "employee"
    mode: Literal["web", "slack"] = "web"
    es_url: str
    es_api_key: str
    slack_bot_token: str | None = None
    slack_signing_secret: str | None = None


@app.post("/api/auth/setup")
def auth_setup(req: SetupRequest):
    if req.mode == "slack":
        if not req.slack_bot_token:
            raise HTTPException(status_code=400, detail="slack_bot_token is required in slack mode")
        if not req.slack_signing_secret:
            raise HTTPException(status_code=400, detail="slack_signing_secret is required in slack mode")

    # Validate ES credentials by testing the connection
    try:
        client = get_client(req.es_url, req.es_api_key)
        client.info()
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Could not connect to Elasticsearch. Please check your URL and API key.",
        )

    # Ensure indices exist on the user's cluster
    ensure_indices(client)

    # Provision Agent Builder tools + agent
    agent_builder_ok = False
    agent_builder_error = None
    try:
        kibana_url = derive_kibana_url(req.es_url)
        setup_agent_builder(kibana_url, req.es_api_key)
        agent_builder_ok = True
    except Exception as e:
        agent_builder_error = str(e)

    # Upsert user and create session
    user = upsert_user(
        req.name,
        req.email,
        req.es_url,
        req.es_api_key,
        role=req.role,
        mode=req.mode,
        slack_bot_token=req.slack_bot_token if req.mode == "slack" else None,
        slack_signing_secret=req.slack_signing_secret if req.mode == "slack" else None,
    )
    token = create_session(user["id"])

    result = {
        "token": token,
        "user": {"id": user["id"], "name": user["name"], "email": user["email"], "role": user["role"], "mode": user.get("mode", "web")},
        "agent_builder": {"ok": agent_builder_ok},
    }
    if agent_builder_error:
        result["agent_builder"]["error"] = agent_builder_error
    return result


@app.get("/api/auth/me")
def auth_me(request: Request):
    user = get_current_user(request)
    return {"user": {"id": user["id"], "name": user["name"], "email": user["email"], "role": user["role"], "mode": user.get("mode", "web")}}


@app.post("/api/auth/logout")
def auth_logout(request: Request):
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        delete_session(auth[7:])
    return {"ok": True}


# ------------------------------------------------------------
# Slack integration (slash command)
# ------------------------------------------------------------
def _verify_slack_signature(signing_secret: str, body: bytes, timestamp: str, signature: str) -> bool:
    base = f"v0:{timestamp}:{body.decode()}".encode()
    digest = hmac.new(signing_secret.encode(), base, hashlib.sha256).hexdigest()
    expected = f"v0={digest}"
    return hmac.compare_digest(expected, signature)


def _parse_slack_ticket(text: str) -> tuple[str, str]:
    """
    Parse slash command text into (subject, description).
    Accepts "subject | description" or single text.
    """
    raw = (text or "").strip()
    if not raw:
        return ("Slack ticket", "")
    if " | " in raw:
        subject, desc = raw.split(" | ", 1)
        return (subject.strip() or "Slack ticket", desc.strip())
    # First line as subject, full text as description
    first_line = raw.splitlines()[0].strip()
    return (first_line or "Slack ticket", raw)


async def _post_slack_message(token: str, channel: str, text: str):
    import httpx
    url = "https://slack.com/api/chat.postMessage"
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    payload = {"channel": channel, "text": text}
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(url, headers=headers, json=payload)
        if resp.status_code >= 400 or not resp.json().get("ok"):
            raise RuntimeError(f"Slack post failed: {resp.text}")


def _find_slack_user_by_signature(body: bytes, timestamp: str, signature: str) -> dict | None:
    for user in get_slack_enabled_users():
        secret = user.get("slack_signing_secret")
        if secret and _verify_slack_signature(secret, body, timestamp, signature):
            return user
    return None


async def _handle_slack_triage(user: dict, channel_id: str, user_text: str, slack_user: str | None):
    if not user.get("slack_bot_token"):
        raise RuntimeError("Slack bot token not configured for this account.")

    es_url = user["es_url"]
    es_api_key = user["es_api_key"]
    client = get_client(es_url, es_api_key)

    subject, description = _parse_slack_ticket(user_text)
    if not description:
        raise RuntimeError("Please provide a ticket description. Example: /triage Login broken | Users see 502 on checkout")

    ticket_id = f"T-{uuid.uuid4().hex[:8].upper()}"
    text = f"{subject}\n\n{description}".strip()
    doc = {
        "ticket_id": ticket_id,
        "subject": subject,
        "description": description,
        "customer": None,
        "tags": [],
        "text": text,
        "status": "new",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "created_by": slack_user,
        "channel": "slack",
    }
    client.index(index="tickets", id=ticket_id, document=doc, refresh="wait_for")

    # Run triage (Agent Builder primary, fallback local)
    try:
        kibana_url = derive_kibana_url(es_url)
        triage_result = ab_run_triage(kibana_url, es_api_key, ticket_id, text, {})
    except Exception:
        triage_result = triage_ticket(ticket_id, force=True, es_url=es_url, es_api_key=es_api_key)["update"]

    reasoning_steps = triage_result.pop("reasoning_steps", [])
    agent_message = triage_result.pop("agent_message", "")

    review_required = triage_result.get("review_required", False)
    status = "needs_review" if review_required else "triaged"
    triage_result["status"] = status

    update_ticket(client, ticket_id, triage_result)

    summary_lines = [
        f"*Triage complete* for `{ticket_id}`",
        f"Category: `{triage_result.get('category','unknown')}`",
        f"Priority: `{triage_result.get('priority','P2')}`",
        f"Team: `{triage_result.get('assigned_team','support')}`",
        f"Confidence: `{triage_result.get('confidence','—')}`",
        f"Status: `{status}`",
    ]
    if triage_result.get("duplicate_of"):
        summary_lines.append(f"Duplicate of: `{triage_result['duplicate_of']}`")
    if triage_result.get("missing_fields"):
        summary_lines.append(f"Missing fields: {', '.join(triage_result['missing_fields'])}")
    if triage_result.get("suggested_reply"):
        summary_lines.append("\n*Suggested reply:*")
        summary_lines.append(triage_result["suggested_reply"][:1200])
    if agent_message:
        summary_lines.append("\n*Agent note:*")
        summary_lines.append(agent_message[:1200])
    if reasoning_steps:
        summary_lines.append("\n*Reasoning steps:*")
        summary_lines.append("\n".join(f"- {s}" for s in reasoning_steps)[:1200])

    await _post_slack_message(user["slack_bot_token"], channel_id, "\n".join(summary_lines))


@app.post("/api/slack/command")
async def slack_command(request: Request, background: BackgroundTasks):
    body = await request.body()
    timestamp = request.headers.get("X-Slack-Request-Timestamp", "")
    signature = request.headers.get("X-Slack-Signature", "")
    if not timestamp or not signature:
        raise HTTPException(status_code=401, detail="Missing Slack signature headers")
    user = _find_slack_user_by_signature(body, timestamp, signature)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid Slack signature")

    payload = {k: v[0] for k, v in parse_qs(body.decode()).items()}
    channel_id = payload.get("channel_id")
    text = payload.get("text", "")
    user_name = payload.get("user_name")
    if not channel_id:
        raise HTTPException(status_code=400, detail="Missing channel_id")

    async def _bg():
        try:
            await _handle_slack_triage(user, channel_id, text, user_name)
        except Exception as e:
            # Best effort: attempt to notify channel if we can
            if user and user.get("slack_bot_token"):
                try:
                    await _post_slack_message(user["slack_bot_token"], channel_id, f"Triage failed: {e}")
                except Exception:
                    pass

    background.add_task(_bg)
    return PlainTextResponse("Triage started. I will post results here shortly.")


# ------------------------------------------------------------
# Agent Builder management
# ------------------------------------------------------------
@app.post("/api/agent-builder/enable")
def ab_enable(request: Request):
    """Enable Agent Builder in Kibana settings and provision tools + agent."""
    user = get_current_user(request)
    try:
        kibana_url = derive_kibana_url(user["es_url"])
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    try:
        result = enable_agent_builder(kibana_url, user["es_api_key"])
        return {"ok": True, "agent_builder": {"ok": True, **result}}
    except Exception as e:
        raise HTTPException(
            status_code=502,
            detail=f"Could not enable Agent Builder: {e}",
        )


@app.get("/api/agent-builder/mcp-config")
def ab_mcp_config(request: Request, space_name: str | None = None):
    """Return judge-friendly Elastic MCP connection details without exposing secrets."""
    user = get_current_user(request)
    try:
        return {
            "partner_track": "Elastic",
            "mcp_url": build_elastic_mcp_url(user["es_url"], space_name),
            "client_config": build_elastic_mcp_client_config(user["es_url"], space_name),
            "secret_env": {
                "ELASTIC_API_KEY": "Use the same Elastic API key entered during setup."
            },
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/api/hackathon/manifest")
def hackathon_manifest(request: Request):
    """Summarize the submission track, MCP integration, and demo mission."""
    user = get_current_user(request)
    try:
        return build_agent_builder_submission_manifest(user["es_url"])
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


# ------------------------------------------------------------
# Protected routes
# ------------------------------------------------------------
@app.post("/api/tickets")
def create_ticket(req: TicketCreate, request: Request):
    client = get_es_client(request)

    ticket_id = req.ticket_id or f"T-{uuid.uuid4().hex[:8].upper()}"

    # agent expects ticket["text"]
    text = f"{req.subject}\n\n{req.description}".strip()

    doc = {
        "ticket_id": ticket_id,
        "subject": req.subject,
        "description": req.description,
        "customer": req.customer,
        "tags": req.tags or [],
        "text": text,
        "status": "new",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    # IMPORTANT: ES _id = ticket_id so triage can fetch by id
    client.index(index="tickets", id=ticket_id, document=doc, refresh="wait_for")

    return {"ok": True, "ticket_id": ticket_id, "ticket": doc}


class RunTriageReq(BaseModel):
    ticket_id: str
    force: bool = False


@app.post("/api/triage/run")
def run_triage(req: RunTriageReq, request: Request):
    user = get_current_user(request)
    es_url = user["es_url"]
    es_api_key = user["es_api_key"]
    client = get_client(es_url, es_api_key)

    # 1. Fetch ticket from ES
    try:
        ticket = get_ticket(client, req.ticket_id)
    except ValueError:
        raise HTTPException(status_code=404, detail=f"Ticket {req.ticket_id} not found")

    # Skip if already triaged (unless forced)
    if ticket.get("status") in ("triaged", "needs_review") and not req.force:
        return {
            "ok": True,
            "skipped": True,
            "reason": f"{req.ticket_id} already processed. Use force to re-run.",
            "ticket_id": req.ticket_id,
            "status": ticket.get("status"),
        }

    ticket_text = ticket.get("text", "")
    ticket_metadata = {
        "customer_tier": ticket.get("customer_tier"),
        "channel": ticket.get("channel"),
        "product": ticket.get("product"),
        "tags": ticket.get("tags"),
    }

    # 2. Call Agent Builder for LLM-powered triage
    try:
        kibana_url = derive_kibana_url(es_url)
        triage_result = ab_run_triage(
            kibana_url, es_api_key, req.ticket_id, ticket_text, ticket_metadata
        )
    except Exception as e:
        # Fallback to rule-based triage if Agent Builder fails
        try:
            return triage_ticket(
                req.ticket_id, force=req.force,
                es_url=es_url, es_api_key=es_api_key,
            )
        except Exception as fallback_err:
            raise HTTPException(status_code=500, detail=str(fallback_err))

    # 3. Extract reasoning steps before writing to ES
    reasoning_steps = triage_result.pop("reasoning_steps", [])
    agent_message = triage_result.pop("agent_message", "")

    # 4. Determine status
    review_required = triage_result.get("review_required", False)
    status = "needs_review" if review_required else "triaged"
    triage_result["status"] = status

    # 5. Bug handling
    bug_severity = triage_result.get("bug_severity")
    bug_id = ticket.get("bug_id")
    duplicate_of = triage_result.get("duplicate_of")

    if not review_required and not duplicate_of:
        triage_data = {
            "category": triage_result.get("category", "unknown"),
            "priority": triage_result.get("priority", "P2"),
        }
        if not bug_id and not bug_exists_for_ticket(client, req.ticket_id):
            bug_id = maybe_create_bug(
                client, req.ticket_id, triage_data, ticket_text,
                es_url=es_url, es_api_key=es_api_key,
            )
        elif not bug_id:
            bug_id = get_bug_id_for_ticket(client, req.ticket_id)

    triage_result["bug_id"] = bug_id

    # 6. Write results to ES
    update_ticket(client, req.ticket_id, triage_result)

    log_action(
        client,
        ticket_id=req.ticket_id,
        action_type="triage_completed",
        reason="Agent Builder LLM triage",
        payload={
            "category": triage_result.get("category"),
            "priority": triage_result.get("priority"),
            "assigned_team": triage_result.get("assigned_team"),
            "confidence": triage_result.get("confidence"),
            "duplicate_of": duplicate_of,
            "bug_id": bug_id,
        },
    )

    # 7. Return result with reasoning for the frontend
    return {
        "ok": True,
        "skipped": False,
        "ticket_id": req.ticket_id,
        "update": triage_result,
        "reasoning_steps": reasoning_steps,
        "agent_message": agent_message,
    }


@app.get("/api/tickets/triaged")
def get_triaged_tickets(request: Request):
    """Return all tickets with post-triage statuses."""
    client = get_es_client(request)
    try:
        resp = client.search(
            index="tickets",
            size=1000,
            query={
                "terms": {"status": ["triaged", "needs_review", "in_progress", "solved", "escalated", "no_answer"]}
            },
            sort=[{"created_at": {"order": "desc"}}],
        )
        tickets = []
        for hit in resp["hits"]["hits"]:
            doc = hit["_source"]
            doc.setdefault("ticket_id", hit["_id"])
            tickets.append(doc)
        return {"tickets": tickets}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class ReviewAction(BaseModel):
    action: str  # "approve" or "reject"
    assigned_to: str | None = None


@app.post("/api/tickets/{ticket_id}/review")
def review_ticket(ticket_id: str, req: ReviewAction, request: Request):
    """Approve or reject a ticket that needs human review."""
    user = get_current_user(request)
    client = get_es_client(request)

    if req.action not in ("approve", "reject"):
        raise HTTPException(status_code=400, detail="action must be 'approve' or 'reject'")

    # Verify ticket exists
    try:
        get_ticket(client, ticket_id)
    except ValueError:
        raise HTTPException(status_code=404, detail=f"Ticket {ticket_id} not found")

    if req.action == "approve":
        updates = {"status": "triaged", "review_required": False}
        if req.assigned_to:
            updates["assigned_to"] = req.assigned_to
        update_ticket(client, ticket_id, updates)
    else:
        update_ticket(client, ticket_id, {"status": "rejected"})

    log_action(
        client,
        ticket_id=ticket_id,
        action_type=f"human_{req.action}",
        reason=f"Human review: {req.action}d by {user.get('name', 'unknown')}",
        payload={"action": req.action, "reviewer": user.get("name")},
    )

    return {"ok": True, "ticket_id": ticket_id, "new_status": "triaged" if req.action == "approve" else "rejected"}


@app.get("/api/stats")
def get_stats(request: Request):
    """Return live ticket counts from Elasticsearch."""
    client = get_es_client(request)

    try:
        total = client.count(index="tickets")["count"]
    except Exception:
        total = 0

    try:
        triaged = client.count(index="tickets", body={
            "query": {"term": {"status": "triaged"}}
        })["count"]
    except Exception:
        triaged = 0

    try:
        needs_review = client.count(index="tickets", body={
            "query": {"term": {"status": "needs_review"}}
        })["count"]
    except Exception:
        needs_review = 0

    try:
        bugs = client.count(index="bugs")["count"]
    except Exception:
        bugs = 0

    try:
        in_progress = client.count(index="tickets", body={
            "query": {"term": {"status": "in_progress"}}
        })["count"]
    except Exception:
        in_progress = 0

    try:
        solved = client.count(index="tickets", body={
            "query": {"term": {"status": "solved"}}
        })["count"]
    except Exception:
        solved = 0

    try:
        escalated = client.count(index="tickets", body={
            "query": {"term": {"status": "escalated"}}
        })["count"]
    except Exception:
        escalated = 0

    try:
        no_answer = client.count(index="tickets", body={
            "query": {"term": {"status": "no_answer"}}
        })["count"]
    except Exception:
        no_answer = 0

    return {
        "total": total,
        "triaged": triaged,
        "needs_review": needs_review,
        "bugs": bugs,
        "in_progress": in_progress,
        "solved": solved,
        "escalated": escalated,
        "no_answer": no_answer,
    }


def _parse_iso_datetime(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except Exception:
        return None


@app.get("/api/stats/metrics")
def get_stats_metrics(request: Request):
    """Return product-style metrics for dashboard graphs."""
    client = get_es_client(request)

    try:
        resp = client.search(
            index="tickets",
            size=5000,
            _source=[
                "created_at",
                "resolved_at",
                "status",
                "duplicate_of",
                "review_required",
            ],
            query={"match_all": {}},
        )
        tickets = [hit.get("_source", {}) for hit in resp.get("hits", {}).get("hits", [])]
    except Exception:
        tickets = []

    total = len(tickets)
    processed = [t for t in tickets if t.get("status") and t.get("status") != "new"]
    total_processed = len(processed)
    actionable_statuses = ("triaged", "in_progress", "solved", "escalated", "no_answer")

    duplicate_count = sum(1 for t in processed if t.get("duplicate_of"))
    duplicate_rate = (duplicate_count / total_processed * 100.0) if total_processed else 0.0

    auto_denominator = sum(1 for t in tickets if t.get("status") in actionable_statuses)
    auto_numerator = sum(
        1
        for t in tickets
        if t.get("review_required") is False
        and t.get("status") in actionable_statuses
    )
    auto_triaged_rate = (auto_numerator / auto_denominator * 100.0) if auto_denominator else 0.0

    resolution_durations_hours = []
    for t in tickets:
        if t.get("status") not in ("solved", "escalated", "no_answer"):
            continue
        created_at = _parse_iso_datetime(t.get("created_at"))
        resolved_at = _parse_iso_datetime(t.get("resolved_at"))
        if not created_at or not resolved_at:
            continue
        delta_hours = (resolved_at - created_at).total_seconds() / 3600.0
        if delta_hours >= 0:
            resolution_durations_hours.append(delta_hours)

    resolution_turnaround_hours = (
        round(float(median(resolution_durations_hours)), 2)
        if resolution_durations_hours else None
    )

    today = datetime.now(timezone.utc).date()
    trend_days = 7
    date_keys = [(today - timedelta(days=i)).isoformat() for i in range(trend_days - 1, -1, -1)]
    trend_map = {
        day: {"label": day[5:], "processed": 0, "duplicates": 0, "auto_num": 0, "auto_den": 0}
        for day in date_keys
    }

    for t in tickets:
        created = _parse_iso_datetime(t.get("created_at"))
        if not created:
            continue
        day_key = created.date().isoformat()
        if day_key not in trend_map:
            continue

        row = trend_map[day_key]
        if t.get("status") and t.get("status") != "new":
            row["processed"] += 1
            if t.get("duplicate_of"):
                row["duplicates"] += 1
        if t.get("status") in actionable_statuses:
            row["auto_den"] += 1
            if (
                t.get("review_required") is False
                and t.get("status") in actionable_statuses
            ):
                row["auto_num"] += 1

    trend = []
    for day in date_keys:
        row = trend_map[day]
        trend.append({
            "label": row["label"],
            "duplicate_rate": round((row["duplicates"] / row["processed"] * 100.0), 1) if row["processed"] else 0.0,
            "auto_triaged_rate": round((row["auto_num"] / row["auto_den"] * 100.0), 1) if row["auto_den"] else 0.0,
        })

    return {
        "duplicate_rate": round(duplicate_rate, 1),
        "duplicate_count": duplicate_count,
        "resolution_turnaround_hours": resolution_turnaround_hours,
        "auto_triaged_rate": round(auto_triaged_rate, 1),
        "auto_triaged_count": auto_numerator,
        "total_tickets": total,
        "trend": trend,
    }


@app.post("/api/tickets/{ticket_id}/assign")
def assign_ticket(ticket_id: str, req: AssignRequest, request: Request):
    """Assign a ticket to an employee (admin only)."""
    user = require_admin(request)
    client = get_es_client(request)

    try:
        get_ticket(client, ticket_id)
    except ValueError:
        raise HTTPException(status_code=404, detail=f"Ticket {ticket_id} not found")

    update_ticket(client, ticket_id, {"assigned_to": req.assigned_to, "status": "in_progress"})

    log_action(
        client,
        ticket_id=ticket_id,
        action_type="assigned",
        reason=f"Assigned to {req.assigned_to} by {user.get('name', 'unknown')}",
        payload={"assigned_to": req.assigned_to, "assigned_by": user.get("name")},
    )

    return {"ok": True, "ticket_id": ticket_id, "assigned_to": req.assigned_to}


@app.post("/api/tickets/{ticket_id}/escalate")
def escalate_ticket(ticket_id: str, request: Request):
    """Escalate a ticket (admin only). Sets priority to P0 and flags as escalated."""
    user = require_admin(request)
    client = get_es_client(request)

    try:
        get_ticket(client, ticket_id)
    except ValueError:
        raise HTTPException(status_code=404, detail=f"Ticket {ticket_id} not found")

    update_ticket(client, ticket_id, {
        "escalated": True,
        "escalated_by": user.get("email", user.get("name", "unknown")),
        "priority": "P0",
        "status": "escalated",
    })

    log_action(
        client,
        ticket_id=ticket_id,
        action_type="escalated",
        reason=f"Escalated by {user.get('name', 'unknown')}",
        payload={"escalated_by": user.get("name")},
    )

    return {"ok": True, "ticket_id": ticket_id, "status": "escalated"}


@app.get("/api/tickets/queue")
def get_ticket_queue(request: Request):
    """Return triaged + in_progress tickets for the employee queue."""
    get_current_user(request)
    client = get_es_client(request)
    try:
        resp = client.search(
            index="tickets",
            size=1000,
            query={
                "terms": {"status": ["triaged", "in_progress"]}
            },
            sort=[{"created_at": {"order": "desc"}}],
        )
        tickets = []
        for hit in resp["hits"]["hits"]:
            doc = hit["_source"]
            doc.setdefault("ticket_id", hit["_id"])
            tickets.append(doc)
        return {"tickets": tickets}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/tickets/{ticket_id}/resolve-assist")
def run_resolve_assist_endpoint(ticket_id: str, request: Request):
    """Run Resolve Assist — Agent Builder primary, fallback to local."""
    user = get_current_user(request)
    es_url = user["es_url"]
    es_api_key = user["es_api_key"]
    client = get_client(es_url, es_api_key)

    try:
        ticket = get_ticket(client, ticket_id)
    except ValueError:
        raise HTTPException(status_code=404, detail=f"Ticket {ticket_id} not found")

    # Mark as in_progress if still triaged
    if ticket.get("status") == "triaged":
        update_ticket(client, ticket_id, {"status": "in_progress"})

    ticket_text = ticket.get("text", "")
    ticket_metadata = {
        "customer_tier": ticket.get("customer_tier"),
        "channel": ticket.get("channel"),
        "product": ticket.get("product"),
        "category": ticket.get("category"),
        "priority": ticket.get("priority"),
    }

    # Try Agent Builder first, fallback to local resolve_assist
    try:
        kibana_url = derive_kibana_url(es_url)
        result = ab_run_resolve(kibana_url, es_api_key, ticket_id, ticket_text, ticket_metadata)
        result["ticket"] = ticket
        result["source"] = "agent_builder"
        return result
    except Exception:
        try:
            result = resolve_assist(ticket_id, es_url, es_api_key)
            result["source"] = "local"
            return result
        except Exception as fallback_err:
            raise HTTPException(status_code=500, detail=str(fallback_err))


@app.post("/api/tickets/{ticket_id}/outcome")
def mark_outcome(ticket_id: str, req: OutcomeRequest, request: Request):
    """Mark the outcome of a ticket (solved/escalated/no_answer)."""
    user = get_current_user(request)
    client = get_es_client(request)

    try:
        get_ticket(client, ticket_id)
    except ValueError:
        raise HTTPException(status_code=404, detail=f"Ticket {ticket_id} not found")

    updates = {
        "status": req.outcome,
        "outcome": req.outcome,
        "resolved_at": datetime.now(timezone.utc).isoformat(),
    }
    if req.notes:
        updates["resolution_notes"] = req.notes

    update_ticket(client, ticket_id, updates)

    log_action(
        client,
        ticket_id=ticket_id,
        action_type="outcome_marked",
        reason=f"Marked as {req.outcome} by {user.get('name', 'unknown')}",
        payload={"outcome": req.outcome, "notes": req.notes, "marked_by": user.get("name")},
    )

    return {"ok": True, "ticket_id": ticket_id, "outcome": req.outcome}


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/api/import/tickets")
def import_tickets(items: List[TicketIn], request: Request):
    client = get_es_client(request)
    success, errors = bulk_upsert(client, "tickets", [i.model_dump() for i in items])
    return {"kind": "tickets", "received": len(items), "success": success, "errors": errors}


@app.post("/api/import/kb_docs")
def import_kb_docs(items: List[KBDocIn], request: Request):
    client = get_es_client(request)
    success, errors = bulk_upsert(client, "kb_docs", [i.model_dump() for i in items])
    return {"kind": "kb_docs", "received": len(items), "success": success, "errors": errors}


@app.post("/api/import/resolutions")
def import_resolutions(items: List[ResolutionIn], request: Request):
    client = get_es_client(request)
    success, errors = bulk_upsert(client, "resolutions", [i.model_dump() for i in items])
    return {"kind": "resolutions", "received": len(items), "success": success, "errors": errors}
