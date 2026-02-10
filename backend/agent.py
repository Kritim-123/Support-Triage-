from datetime import datetime, timezone
import uuid
from elastic_client import get_client, semantic_search
import argparse
from elasticsearch import NotFoundError


def get_ticket(client, ticket_id: str) -> dict:
    """
    Retrieve a ticket from Elasticsearch.

    Args:
        client: An Elasticsearch client
        ticket_id: The ID of the ticket to retrieve

    Returns:
        A dictionary containing the ticket's fields

    Raises:
        ValueError: If the ticket is not found in the index 'tickets'
    """
    try:
        resp = client.get(index="tickets", id=ticket_id)
        return resp["_source"]
    except NotFoundError:
        raise ValueError(f"Ticket {ticket_id} not found in index 'tickets'")



def log_action(client, ticket_id: str, action_type: str, reason: str, payload: dict):
    """
    Log an action taken on a ticket to Elasticsearch.

    Args:
        client: An Elasticsearch client
        ticket_id: The ID of the ticket the action was taken on
        action_type: A string describing the type of action taken (e.g. "triage_completed")
        reason: A string describing the reason for the action (e.g. "rule-based triage + semantic retrieval from KB/resolutions")
        payload: A dictionary containing additional metadata about the action

    Returns:
        None
    """
    action_doc = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "ticket_id": ticket_id,
        "action_type": action_type,
        "reason": reason,
        "payload": payload,
    }
    client.index(index="actions", id=str(uuid.uuid4()), document=action_doc, refresh="wait_for")


def update_ticket(client, ticket_id: str, updates: dict):
    """
    Update a ticket in Elasticsearch.

    Args:
        client: An Elasticsearch client
        ticket_id: The ID of the ticket to update
        updates: A dictionary containing the fields to update and their new values

    Returns:
        None
    """
    client.update(
        index="tickets",
        id=ticket_id,
        body={"doc": updates},
        refresh="wait_for"
    )


def rule_based_triage(ticket_text: str) -> dict:
    """
    Perform rule-based triage of a ticket based on its text.

    The current rules are very simple and can be expanded later.

    Args:
        ticket_text: The text of the ticket to triage

    Returns:
        A dictionary containing the triage decision, with keys as follows:
            "category": The category of the ticket (e.g. "outage")
            "priority": The priority of the ticket (e.g. "P0")
            "assigned_team": The team to assign the ticket to (e.g. "payments-oncall")
    """
    t = ticket_text.lower()

    
    if "502" in t or "checkout failing" in t or "cannot pay" in t:
        return {"category": "outage", "priority": "P0", "assigned_team": "payments-oncall"}

    if "invalid token" in t or "key rotation" in t or "jwks" in t:
        return {"category": "auth_issue", "priority": "P1", "assigned_team": "auth-oncall"}

    return {"category": "unknown", "priority": "P2", "assigned_team": "support"}


def draft_reply(ticket: dict, kb_hits: list, resolution_hits: list, triage: dict) -> str:
    # Grab top context snippets (short + readable)
    """
    Draft a reply to the user based on the triage decision, with optional context snippets from the knowledge base and past resolutions.

    Args:
        ticket: A dictionary representing the ticket, with keys as defined in the Elasticsearch mapping
        kb_hits: A list of dictionaries representing the top knowledge base documents matching the ticket text
        resolution_hits: A list of dictionaries representing the top past resolutions matching the ticket text
        triage: A dictionary containing the triage decision, with keys as follows:
            "category": The category of the ticket (e.g. "outage")
            "priority": The priority of the ticket (e.g. "P0")
            "assigned_team": The team to assign the ticket to (e.g. "payments-oncall")

    Returns:
        A string representing the draft reply to the user, including the triage decision and optional context snippets
    """
    top_kb = kb_hits[0]["_source"]["content"] if kb_hits else ""
    top_res = resolution_hits[0]["_source"]["text"] if resolution_hits else ""

    return (
        f"Hi — thanks for reporting this.\n\n"
        f"We’re investigating and have categorized this as **{triage['category']}** "
        f"with priority **{triage['priority']}**.\n\n"
        f"Immediate checks / mitigation based on similar cases:\n"
        f"- {top_kb}\n\n"
        f"Similar past resolution:\n"
        f"- {top_res}\n\n"
        f"Next steps:\n"
        f"1) Confirm current impact and whether all regions are affected.\n"
        f"2) We’ll share updates as we narrow down root cause.\n\n"
        f"— Support"
    )


def triage_ticket(ticket_id: str, force: bool = False, es_url: str = None, es_api_key: str = None) -> dict:
    """
    Perform automated triage of a ticket based on its text.

    The current rules are as follows:
        1. If the ticket is already processed (triaged/needs_review) and force is False, skip it.
        2. Perform rule-based triage.
        3. Perform semantic search against the knowledge base and past resolutions.
        4. Compute a confidence score based on the triage decision, knowledge base and past resolutions.
        5. If the confidence score is below 0.45, mark the ticket for human review.
        6. If the ticket is a duplicate, mark it as such and link it to the original ticket.
        7. If the ticket is missing required information, ask the user to provide it.
        8. If the ticket requires human review, log the action and return the ticket with a suggested reply.
        9. Otherwise, log the action and update the ticket with the triage decision.

    Args:
        ticket_id: The ID of the ticket to triage
        force: A boolean indicating whether to force the triage of an already processed ticket

    Returns:
        A dictionary containing the result of the triage, with keys as follows:
            "ok": A boolean indicating whether the triage was successful
            "skipped": A boolean indicating whether the triage was skipped (e.g. due to the ticket already being processed)
            "ticket_id": The ID of the ticket being triaged
            "update": A dictionary containing the updated fields of the ticket, including the triage decision and any additional metadata
    """
    client = get_client(es_url, es_api_key)

    ticket = get_ticket(client, ticket_id)

    if ticket.get("status") in ("triaged", "needs_review") and not force:
        return {
            "ok": True,
            "skipped": True,
            "reason": f"{ticket_id} already processed (triaged/needs_review). Use force to re-run.",
            "ticket_id": ticket_id,
            "status": ticket.get("status"),
        }

    text = ticket.get("text", "")

    kb_hits = semantic_search(client, "kb_docs", "content", text, k=3)
    res_hits = semantic_search(client, "resolutions", "text", text, k=3)

    triage = rule_based_triage(text)

    dup = find_duplicate_ticket(client, ticket_id, text)
    missing = compute_missing_fields(text, triage["category"])

    confidence = compute_confidence(triage, kb_hits, res_hits, dup=dup, missing=missing)
    review_required = confidence < 0.45
    status = "needs_review" if review_required else "triaged"

    bug_id = ticket.get("bug_id")

    if review_required:
        pass
    elif dup:
        original_ticket_id = dup["ticket_id"]
        bug_id = get_ticket_bug_id(client, original_ticket_id) or get_bug_id_for_ticket(client, original_ticket_id)
    else:
        if not bug_id and not bug_exists_for_ticket(client, ticket_id):
            bug_id = maybe_create_bug(client, ticket_id, triage, text)
        elif not bug_id:
            bug_id = get_bug_id_for_ticket(client, ticket_id)

    reply = draft_reply(ticket, kb_hits, res_hits, triage)

    if missing:
        ask = "To help us resolve faster, please share: " + ", ".join(missing) + ".\n\n"
        reply = ask + reply

    if review_required:
        reply = "This ticket needs human review before we take automated action.\n\n" + reply

    update_payload = {
        **triage,
        "status": status,
        "confidence": confidence,
        "review_required": review_required,
        "suggested_reply": reply,
        "missing_fields": missing,
        "duplicate_of": dup["ticket_id"] if dup else None,
        "bug_id": bug_id,
    }

    update_ticket(client, ticket_id, update_payload)

    log_action(
        client,
        ticket_id=ticket_id,
        action_type="triage_completed",
        reason="Rule-based triage + semantic retrieval + dup check + bug creation",
        payload={
            "kb_top_ids": [h["_id"] for h in kb_hits],
            "resolution_top_ids": [h["_id"] for h in res_hits],
            "duplicate": dup,
            "missing_fields": missing,
            "bug_id": bug_id,
            "assigned_team": triage["assigned_team"],
            "priority": triage["priority"],
            "category": triage["category"],
        },
    )

    return {"ok": True, "skipped": False, "ticket_id": ticket_id, "update": update_payload}


def find_duplicate_ticket(client, ticket_id: str, text: str, threshold: float = 15.0): ## Need to fine tune threshold
    """
    Find a duplicate ticket for the given ticket_id and text.

    The function performs a semantic search on the tickets index for the given text
    and returns the top hit if its score is above the given threshold.

    Args:
        client: An Elasticsearch client
        ticket_id: The ID of the ticket to find a duplicate for
        text: The text to search for
        threshold: The minimum score required for a hit to be considered a duplicate

    Returns:
        A dictionary containing the ID of the duplicate ticket and its score if a duplicate is found, otherwise None
    """
    hits = semantic_search(client, "tickets", "text", text, k=5)

    # Remove self
    hits = [h for h in hits if h["_id"] != ticket_id]
    if not hits:
        return None

    top = hits[0]
    if top["_score"] >= threshold:
        return {"ticket_id": top["_id"], "score": top["_score"]}
    return None


def compute_missing_fields(ticket_text: str, category: str) -> list[str]:
    """
    Compute the missing fields for a given ticket text and category.

    The function uses very simple heuristics to determine which fields are missing
    from the ticket text. It currently checks for the following fields:

    - For outages: region, request_id / correlation_id, start_time, affected_endpoint
    - For auth issues and bugs: app_version/build, repro_steps

    Args:
        ticket_text: The text of the ticket to compute missing fields for
        category: The category of the ticket (outage, auth_issue, bug)

    Returns:
        A list of strings representing the missing fields
    """
    t = ticket_text.lower()
    missing = []

    if category == "outage":
        # Very simple heuristics (we can improve later)
        if "region" not in t and "us-" not in t and "eu-" not in t:
            missing.append("region")
        if "request_id" not in t and "req-" not in t and "correlation" not in t:
            missing.append("request_id / correlation_id")
        if "since" not in t and "started" not in t and "at " not in t:
            missing.append("start_time")
        if "endpoint" not in t and "checkout" not in t and "payment" not in t:
            missing.append("affected_endpoint")

    if category in ("auth_issue", "bug"):
        if "version" not in t and "build" not in t:
            missing.append("app_version/build")
        if "steps" not in t and "reproduce" not in t:
            missing.append("repro_steps")

    return missing


def maybe_create_bug(client, ticket_id: str, triage: dict, ticket_text: str,
                     es_url: str = None, es_api_key: str = None):
    """
    Maybe create a bug based on the triage decision and ticket text.

    If the ticket's priority is not critical or high, or if the category is not outage, bug, or auth_issue, return None.

    Otherwise create a new bug with the given information and write it to Elasticsearch.

    Args:
        client: An Elasticsearch client (used if es_url/es_api_key not provided)
        ticket_id: The ID of the ticket
        triage: Triage decision dict with 'priority' and 'category'
        ticket_text: The ticket text
        es_url: Optional ES URL to create a fresh client
        es_api_key: Optional ES API key to create a fresh client

    Returns:
        The ID of the created bug if successful, otherwise None
    """
    if triage["priority"] not in ("P0", "P1"):
        return None
    if triage["category"] not in ("outage", "bug", "auth_issue"):
        return None

    if es_url and es_api_key:
        client = get_client(es_url, es_api_key)

    bug_id = f"BUG-{uuid.uuid4().hex[:8]}"
    doc = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "ticket_id": ticket_id,
        "severity": "critical" if triage["priority"] == "P0" else "high",
        "summary": ticket_text.split("\n")[0].replace("Subject:", "").strip(),
        "details": ticket_text,
        "status": "open",
    }
    client.index(index="bugs", id=bug_id, document=doc, refresh="wait_for")
    return bug_id


def compute_confidence(
    triage: dict,
    kb_hits: list,
    res_hits: list,
    dup: dict | None = None,
    missing: list[str] | None = None,
) -> float:
    """
    Compute a confidence score for the given triage decision and supporting evidence.

    The score is computed from the following factors:
    1. Rule-based signals (category and priority)
    2. Retrieval strength (top hit scores)
    3. Duplicate signal (very strong)
    4. Missing fields penalty

    The final score is clamped between 0.0 and 1.0.
    """
    score = 0.0
    missing = missing or []

    # -------------------------
    # 1) Rule-based signals
    # -------------------------
    if triage.get("category") in ("outage", "auth_issue", "bug"):
        score += 0.35
    elif triage.get("category") == "unknown":
        score -= 0.25

    if triage.get("priority") == "P0":
        score += 0.15
    elif triage.get("priority") == "P1":
        score += 0.10

    # -------------------------
    # 2) Retrieval strength (top hit scores)
    # -------------------------
    if kb_hits:
        score += min(0.25, kb_hits[0]["_score"] / 100.0) ## Need to fine tune it based on results
    if res_hits:
        score += min(0.25, res_hits[0]["_score"] / 100.0) ## Need to fine tune it based on results

    # -------------------------
    # 3) Duplicate signal (very strong)
    # -------------------------
    if dup:
        # If you found a duplicate, you likely know what's happening
        score += 0.15

        # Bonus: if the duplicate score is very high
        dup_score = dup.get("score", 0.0)
        if dup_score >= 20:
            score += 0.05

    # -------------------------
    # 4) Missing fields penalty
    # -------------------------
    m = len(missing)
    if m >= 1:
        score -= 0.05
    if m >= 2:
        score -= 0.10
    if m >= 4:
        score -= 0.15

    # clamp 0..1
    return max(0.0, min(1.0, score))

def bug_exists_for_ticket(client, ticket_id: str) -> bool:
    r = client.search(index="bugs", size=1, query={"term": {"ticket_id": ticket_id}})
    return r["hits"]["total"]["value"] > 0

def get_bug_id_for_ticket(client, ticket_id: str) -> str | None:
    """
    Return the newest bug document ID associated with a ticket_id, or None.
    """
    r = client.search(
        index="bugs",
        size=1,
        sort="created_at:desc",
        query={"term": {"ticket_id": ticket_id}},
    )
    hits = r["hits"]["hits"]
    return hits[0]["_id"] if hits else None


def resolve_assist(ticket_id: str, es_url: str, es_api_key: str) -> dict:
    """
    Run Resolve Assist for an employee working on a ticket.

    Gathers KB articles, past resolutions, similar tickets, fix steps,
    clarification questions, and a draft follow-up message.
    """
    client = get_client(es_url, es_api_key)
    ticket = get_ticket(client, ticket_id)
    text = ticket.get("text", "")

    kb_hits = semantic_search(client, "kb_docs", "content", text, k=5)
    resolution_hits = semantic_search(client, "resolutions", "text", text, k=5)
    similar_raw = semantic_search(client, "tickets", "text", text, k=6)
    similar_tickets = [h for h in similar_raw if h["_id"] != ticket_id][:5]

    # Build fix steps from top resolution
    fix_steps = []
    if resolution_hits:
        top_fix = resolution_hits[0]["_source"].get("fix", "")
        import re as _re
        parts = _re.split(r'\d+[\.\)]\s*', top_fix)
        fix_steps = [s.strip() for s in parts if s.strip()]
        if not fix_steps and top_fix.strip():
            fix_steps = [s.strip() for s in top_fix.split(";") if s.strip()]

    # Clarification questions from missing fields
    category = ticket.get("category", "unknown")
    missing = compute_missing_fields(text, category)
    clarification_questions = [f"Can you provide the {f}?" for f in missing]

    # Draft follow-up from top hits
    draft_parts = []
    if kb_hits:
        draft_parts.append(f"Based on our knowledge base: {kb_hits[0]['_source'].get('content', '')[:300]}")
    if resolution_hits:
        draft_parts.append(f"A similar issue was resolved by: {resolution_hits[0]['_source'].get('fix', '')}")
    draft_followup = "\n\n".join(draft_parts) if draft_parts else "No relevant context found to draft a follow-up."

    return {
        "ticket": ticket,
        "kb_hits": [{"_id": h["_id"], "_score": h["_score"], **h["_source"]} for h in kb_hits],
        "resolution_hits": [{"_id": h["_id"], "_score": h["_score"], **h["_source"]} for h in resolution_hits],
        "similar_tickets": [{"_id": h["_id"], "_score": h["_score"], **h["_source"]} for h in similar_tickets],
        "fix_steps": fix_steps,
        "clarification_questions": clarification_questions,
        "draft_followup": draft_followup,
    }


def get_ticket_bug_id(client, ticket_id: str) -> str | None:
    """
    Return the bug ID associated with a ticket, or None if the ticket is not found.

    Args:
        client: An Elasticsearch client
        ticket_id: The ID of the ticket to retrieve the bug ID for

    Returns:
        The bug ID associated with the ticket, or None
    """
    try:
        t = client.get(index="tickets", id=ticket_id)
    except NotFoundError:
        raise ValueError(f"Ticket {ticket_id} not found in index 'tickets'")
    return t.get("bug_id")



if __name__ == "__main__":
    import os
    from pathlib import Path
    from dotenv import load_dotenv

    env_path = Path(__file__).resolve().parent / ".env"
    load_dotenv(dotenv_path=str(env_path))

    parser = argparse.ArgumentParser(description="Support Triage + Auto Resolution Agent")
    parser.add_argument("--ticket", required=True, help="Ticket ID like T-1001")
    parser.add_argument("--force", action="store_true", help="Re-run triage even if already triaged")
    args = parser.parse_args()

    triage_ticket(
        args.ticket,
        force=args.force,
        es_url=os.getenv("ELASTIC_URL"),
        es_api_key=os.getenv("ELASTIC_CLIENT_API_KEY"),
    )

