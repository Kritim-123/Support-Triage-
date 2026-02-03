from datetime import datetime, timezone
import uuid
from elastic_client import get_client, semantic_search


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


def triage_ticket(ticket_id: str):
    """
    Perform automated triage of a ticket and write results back to Elasticsearch.

    Args:
        ticket_id: The ID of the ticket to triage

    Returns:
        None

    Side effects:
        Updates the ticket in Elasticsearch with the triage decision and suggested reply.
        Writes an audit log entry to Elasticsearch with the action taken and relevant metadata.
    """
    client = get_client()

    ticket = get_ticket(client, ticket_id)
    text = ticket.get("text", "")

    # Retrieve context
    kb_hits = semantic_search(client, "kb_docs", "content", text, k=3)
    res_hits = semantic_search(client, "resolutions", "text", text, k=3)

    # Decide (rules-first)
    triage = rule_based_triage(text)

    # Compose reply
    reply = draft_reply(ticket, kb_hits, res_hits, triage)

    # Write back to ticket
    update_payload = {
        **triage,
        "status": "triaged",
        "suggested_reply": reply,
        "missing_fields": [],   # later: compute required info
        "duplicate_of": None,   # later: detect duplicates
    }
    update_ticket(client, ticket_id, update_payload)

    # Audit log
    log_action(
        client,
        ticket_id=ticket_id,
        action_type="triage_completed",
        reason="Rule-based triage + semantic retrieval from KB/resolutions",
        payload={
            "kb_top_ids": [h["_id"] for h in kb_hits],
            "resolution_top_ids": [h["_id"] for h in res_hits],
            "assigned_team": triage["assigned_team"],
            "priority": triage["priority"],
            "category": triage["category"],
        },
    )

    print(f"Triaged {ticket_id} and wrote results back to Elasticsearch.")


if __name__ == "__main__":
    triage_ticket("T-1001")
