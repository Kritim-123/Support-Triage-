from elasticsearch import Elasticsearch, helpers
from datetime import datetime, timezone
import uuid


def get_client(es_url: str, es_api_key: str) -> Elasticsearch:
    """Create and return an Elasticsearch client using provided credentials."""
    return Elasticsearch(es_url, api_key=es_api_key)


# Allow semantic model to load if needed
INGESTION_TIMEOUT = 300


# ------------------------------------------------------------
# Index definitions
# ------------------------------------------------------------
INDEX_DEFS = {
    "tickets": {
        "mappings": {
            "properties": {
                "ticket_id": {"type": "keyword"},
                "created_at": {"type": "date"},
                "customer_tier": {"type": "keyword"},
                "channel": {"type": "keyword"},
                "product": {"type": "keyword"},

                # agent outputs
                "category": {"type": "keyword"},
                "priority": {"type": "keyword"},
                "assigned_team": {"type": "keyword"},
                "status": {"type": "keyword"},
                "missing_fields": {"type": "keyword"},
                "duplicate_of": {"type": "keyword"},
                "suggested_reply": {"type": "text"},

                # searchable text
                "text": {"type": "semantic_text"},

                # confidence metrix
                "confidence": {"type": "float"},
                "review_required": {"type": "boolean"},

                # assignment & resolution fields
                "assigned_to": {"type": "keyword"},
                "escalated": {"type": "boolean"},
                "escalated_by": {"type": "keyword"},
                "resolution_notes": {"type": "text"},
                "outcome": {"type": "keyword"},
                "resolved_at": {"type": "date"},
            }
        }
    },

    "kb_docs": {
        "mappings": {
            "properties": {
                "doc_id": {"type": "keyword"},
                "title": {"type": "text"},
                "product": {"type": "keyword"},
                "tags": {"type": "keyword"},
                "content": {"type": "semantic_text"}
            }
        }
    },

    "resolutions": {
        "mappings": {
            "properties": {
                "resolution_id": {"type": "keyword"},
                "product": {"type": "keyword"},
                "category": {"type": "keyword"},
                "root_cause": {"type": "text"},
                "fix": {"type": "text"},
                "text": {"type": "semantic_text"}
            }
        }
    },

    "actions": {
        "mappings": {
            "properties": {
                "timestamp": {"type": "date"},
                "ticket_id": {"type": "keyword"},
                "action_type": {"type": "keyword"},
                "reason": {"type": "text"},
                "payload": {"type": "object", "enabled": True}
            }
        }
    },

    "bugs": {
        "mappings": {
            "properties": {
                "created_at": {"type": "date"},
                "ticket_id": {"type": "keyword"},
                "severity": {"type": "keyword"},
                "summary": {"type": "text"},
                "details": {"type": "text"},
                "status": {"type": "keyword"}
            }
        }
    }
}


def ensure_index(client: Elasticsearch, index_name: str, body: dict):
    """Create an index if it doesn't exist."""
    if not client.indices.exists(index=index_name):
        resp = client.indices.create(index=index_name, body=body)
        print(f"created index: {index_name}")
        return resp
    else:
        print(f"index exists: {index_name}")
        return None


def ensure_indices(client: Elasticsearch):
    """Create all indices defined in INDEX_DEFS if missing."""
    for idx, body in INDEX_DEFS.items():
        ensure_index(client, idx, body)


# ------------------------------------------------------------
# Bulk ingest
# ------------------------------------------------------------
def bulk_index(client: Elasticsearch, index_name: str, docs: list[dict], refresh: str = "wait_for"):
    actions = []
    for d in docs:
        # Copy so caller's list isn't mutated
        d = dict(d)
        doc_id = d.pop("_id", str(uuid.uuid4()))
        actions.append({
            "_op_type": "index",
            "_index": index_name,
            "_id": doc_id,
            "_source": d
        })

    resp = helpers.bulk(
        client.options(request_timeout=INGESTION_TIMEOUT),
        actions,
        refresh=refresh
    )
    print(f"Bulk indexed into {index_name}: {resp}")
    return resp


# ------------------------------------------------------------
# Semantic search helper
# ------------------------------------------------------------
def semantic_search(client: Elasticsearch, index_name: str, field: str, query: str, k: int = 5):
    retriever_object = {
        "standard": {
            "query": {
                "semantic": {
                    "field": field,
                    "query": query
                }
            }
        }
    }
    resp = client.search(index=index_name, retriever=retriever_object, size=k)
    return resp["hits"]["hits"]


# ------------------------------------------------------------
# Demo runner (only runs when executed directly)
# ------------------------------------------------------------
def _demo():
    import os
    from pathlib import Path
    from dotenv import load_dotenv

    env_path = Path(__file__).resolve().parent / ".env"
    load_dotenv(dotenv_path=str(env_path))
    es_url = os.getenv("ELASTIC_URL")
    es_api_key = os.getenv("ELASTIC_CLIENT_API_KEY")

    client = get_client(es_url, es_api_key)
    ensure_indices(client)

    now = datetime.now(timezone.utc).isoformat()

    tickets_docs = [
        {
            "_id": "T-1001",
            "ticket_id": "T-1001",
            "created_at": now,
            "customer_tier": "enterprise",
            "channel": "email",
            "product": "payments",
            "status": "new",
            "text": "Subject: Checkout failing with 502\n\nBody: Customers cannot pay. We are seeing 502 errors at checkout since 9:12am. Need help ASAP."
        },
        {
            "_id": "T-1002",
            "ticket_id": "T-1002",
            "created_at": now,
            "customer_tier": "pro",
            "channel": "chat",
            "product": "auth",
            "status": "new",
            "text": "Subject: Users locked out\n\nBody: Users are getting 'invalid token' after login. Started after we rotated keys."
        },
    ]

    kb_docs_docs = [
        {
            "_id": "DOC-2001",
            "doc_id": "DOC-2001",
            "title": "Troubleshooting 502 errors in checkout",
            "product": "payments",
            "tags": ["502", "gateway", "checkout"],
            "content": "If you see 502 at checkout, check upstream gateway health, recent deploys, and request_id correlation. Mitigation: rollback last deploy; verify gateway timeouts; confirm region status page."
        },
        {
            "_id": "DOC-2002",
            "doc_id": "DOC-2002",
            "title": "Invalid token after key rotation",
            "product": "auth",
            "tags": ["token", "key rotation"],
            "content": "After key rotation, invalid token errors may occur if old keys remain cached. Clear auth cache, ensure JWKS endpoint updated, and restart auth service."
        },
    ]

    resolutions_docs = [
        {
            "_id": "R-3001",
            "resolution_id": "R-3001",
            "product": "payments",
            "category": "outage",
            "root_cause": "Gateway timeout after deploy increased latency.",
            "fix": "Rollback deploy and increase timeout; confirm gateway health.",
            "text": "Symptoms: 502 at checkout after deploy. Final reply: We rolled back the deploy and stabilized gateway timeouts. Please retry payments; monitor for 15 minutes."
        },
        {
            "_id": "R-3002",
            "resolution_id": "R-3002",
            "product": "auth",
            "category": "bug",
            "root_cause": "JWKS cache not refreshed after key rotation.",
            "fix": "Invalidate cache and restart auth service.",
            "text": "Symptoms: invalid token immediately after login post key rotation. Final reply: We refreshed JWKS cache and restarted auth; issue resolved."
        },
    ]

    bulk_index(client, "tickets", tickets_docs)
    bulk_index(client, "kb_docs", kb_docs_docs)
    bulk_index(client, "resolutions", resolutions_docs)

    print("\n--- semantic search: tickets (502 checkout) ---")
    for h in semantic_search(client, "tickets", "text", "checkout 502 errors", 3):
        print(h["_id"], h["_score"], h["_source"].get("ticket_id"))

    print("\n--- semantic search: kb_docs (502 checkout) ---")
    for h in semantic_search(client, "kb_docs", "content", "checkout 502 errors", 3):
        print(h["_id"], h["_score"], h["_source"].get("title"))

    print("\n--- semantic search: resolutions (502 checkout) ---")
    for h in semantic_search(client, "resolutions", "text", "checkout 502 errors after deploy", 3):
        print(h["_id"], h["_score"], h["_source"].get("resolution_id"))


if __name__ == "__main__":
    _demo()
