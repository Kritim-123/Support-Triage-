from elasticsearch import Elasticsearch, helpers
from dotenv import load_dotenv
import os
from datetime import datetime, timezone
import uuid
from pathlib import Path

ENV_PATH = Path(__file__).resolve().parent / ".env"
assert ENV_PATH.exists(), f"Missing .env file at {ENV_PATH}"
load_dotenv(dotenv_path=ENV_PATH)

client = Elasticsearch(
    "https://my-elasticsearch-project-c5bafb.es.us-central1.gcp.elastic.cloud:443",
    api_key=os.getenv("ELASTIC_CLIENT_API_KEY")
)

ingestion_timeout = 300  # allow semantic model to load if needed


# -----------------------------
# Index + mappings for our project
# -----------------------------
INDEX_DEFS = {
    # Stores incoming tickets and the agent's outputs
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

                # main searchable text (subject + body combined)
                "text": {"type": "semantic_text"}
            }
        }
    },

    # Stores knowledge base docs
    "kb_docs": {
        "mappings": {
            "properties": {
                "doc_id": {"type": "keyword"},
                "title": {"type": "text"},
                "product": {"type": "keyword"},
                "tags": {"type": "keyword"},

                # main searchable doc content
                "content": {"type": "semantic_text"}
            }
        }
    },

    # Past tickets distilled into "what worked" and "what didn't"
    "resolutions": {
        "mappings": {
            "properties": {
                "resolution_id": {"type": "keyword"},
                "product": {"type": "keyword"},
                "category": {"type": "keyword"},
                "root_cause": {"type": "text"},
                "fix": {"type": "text"},

                # main searchable text (symptoms + final reply)
                "text": {"type": "semantic_text"}
            }
        }
    },

    # Actions taken on tickets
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

    # Customer feedback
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


def ensure_index(index_name: str, body: dict):
    if not client.indices.exists(index=index_name):
        resp = client.indices.create(index=index_name, body=body)
        print(f"created index: {index_name}")
        return resp
    else:
        print(f"index exists: {index_name}")
        return None


# -----------------------------
# Create indices
# -----------------------------
for idx, body in INDEX_DEFS.items():
    ensure_index(idx, body)


# -----------------------------
# Demo documents
# -----------------------------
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


def bulk_index(index_name: str, docs: list[dict]):
    actions = []
    for d in docs:
        doc_id = d.pop("_id", str(uuid.uuid4()))
        actions.append({
            "_op_type": "index",
            "_index": index_name,
            "_id": doc_id,
            "_source": d
        })

    resp = helpers.bulk(
        client.options(request_timeout=ingestion_timeout),
        actions,
        refresh="wait_for"
    )
    print(f"Bulk indexed into {index_name}: {resp}")


bulk_index("tickets", tickets_docs)
bulk_index("kb_docs", kb_docs_docs)
bulk_index("resolutions", resolutions_docs)


# -----------------------------
# Semantic search
# -----------------------------
def semantic_search(index_name: str, field: str, query: str, k: int = 5):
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


print("\n--- semantic search: tickets (502 checkout) ---")
for h in semantic_search("tickets", "text", "checkout 502 errors", 3):
    print(h["_id"], h["_score"], h["_source"].get("ticket_id"))

print("\n--- semantic search: kb_docs (502 checkout) ---")
for h in semantic_search("kb_docs", "content", "checkout 502 errors", 3):
    print(h["_id"], h["_score"], h["_source"].get("title"))

print("\n--- semantic search: resolutions (502 checkout) ---")
for h in semantic_search("resolutions", "text", "checkout 502 errors after deploy", 3):
    print(h["_id"], h["_score"], h["_source"].get("resolution_id"))
