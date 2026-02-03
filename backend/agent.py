from datetime import datetime, timezone
import uuid
from elastic_client import get_client, semantic_search
import argparse


def get_ticket(client, ticket_id: str) -> dict:
    """
    Retrieve a ticket from Elasticsearch by ID.

    Args:
        client: An Elasticsearch client
        ticket_id: The ID of the ticket to retrieve

    Returns:
        A dictionary representing the ticket, with keys as defined in the Elasticsearch mapping
    """
    resp = client.get(index="tickets", id=ticket_id)
    return resp["_source"]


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
        doc=updates,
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


def triage_ticket(ticket_id: str, force:bool = False):
    """
    Perform triage on a ticket and write the results back to Elasticsearch.

    The function retrieves the ticket from Elasticsearch, performs a semantic search on the knowledge base and past resolutions,
    makes a triage decision based on rules, finds a duplicate ticket if applicable, computes missing fields, creates a bug if necessary,
    drafts a reply to the user, and updates the ticket with the triage results and suggested reply.

    Args:
        ticket_id: The ID of the ticket to triage

    Returns:
        None

    Side effects:
        Writes the triage results and suggested reply back to Elasticsearch, creates a bug if necessary, and logs an action
    """
    client = get_client()

    ticket = get_ticket(client, ticket_id)

    if ticket.get("status") == "triaged" and not force:
        print(f"{ticket_id} already triaged — skipping. Use --force to re-run.")
        return

    text = ticket.get("text", "")

    # Retrieve context
    kb_hits = semantic_search(client, "kb_docs", "content", text, k=3)
    res_hits = semantic_search(client, "resolutions", "text", text, k=3)

    # Decide (rules-first)
    triage = rule_based_triage(text)

    dup = find_duplicate_ticket(client, ticket_id, text)
    missing = compute_missing_fields(text, triage["category"])

    bug_id = maybe_create_bug(client, ticket_id, triage, text)

    reply = draft_reply(ticket, kb_hits, res_hits, triage)

    # If missing fields, prepend a short ask
    if missing:
        ask = "To help us resolve faster, please share: " + ", ".join(missing) + ".\n\n"
        reply = ask + reply

    update_payload = {
        **triage,
        "status": "triaged",
        "suggested_reply": reply,
        "missing_fields": missing,
        "duplicate_of": dup["ticket_id"] if dup else None,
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
    print(f"Triaged {ticket_id} and wrote results back to Elasticsearch.")

def find_duplicate_ticket(client, ticket_id: str, text: str, threshold: float = 15.0):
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


def maybe_create_bug(client, ticket_id: str, triage: dict, ticket_text: str):
    # Only create for serious stuff
    """
    Maybe create a bug based on the triage decision and ticket text.

    If the ticket's priority is not critical or high, or if the category is not outage, bug, or auth_issue, return None.

    Otherwise create a new bug with the given information and write it to Elasticsearch.

    Returns:
        The ID of the created bug if successful, otherwise None
    """
    if triage["priority"] not in ("P0", "P1"):
        return None
    if triage["category"] not in ("outage", "bug", "auth_issue"):
        return None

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



if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Support Triage + Auto Resolution Agent")
    parser.add_argument("--ticket", required=True, help="Ticket ID like T-1001")
    parser.add_argument("--force", action="store_true", help="Re-run triage even if already triaged")
    args = parser.parse_args()

    triage_ticket(args.ticket, force=args.force)

