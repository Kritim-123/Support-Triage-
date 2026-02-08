from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from typing import List
import uuid
from datetime import datetime, timezone
from pydantic import BaseModel
from elastic_client import get_client, ensure_indices
from schemas import TicketIn, KBDocIn, ResolutionIn, TicketCreate
from ingest import bulk_upsert
from agent import triage_ticket
from database import init_db, upsert_user, create_session, get_user_by_session, delete_session
from auth import get_current_user, get_es_client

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
    es_url: str
    es_api_key: str


@app.post("/api/auth/setup")
def auth_setup(req: SetupRequest):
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

    # Upsert user and create session
    user = upsert_user(req.name, req.email, req.es_url, req.es_api_key)
    token = create_session(user["id"])

    return {
        "token": token,
        "user": {"id": user["id"], "name": user["name"], "email": user["email"]},
    }


@app.get("/api/auth/me")
def auth_me(request: Request):
    user = get_current_user(request)
    return {"user": {"id": user["id"], "name": user["name"], "email": user["email"]}}


@app.post("/api/auth/logout")
def auth_logout(request: Request):
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        delete_session(auth[7:])
    return {"ok": True}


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
    try:
        return triage_ticket(
            req.ticket_id,
            force=req.force,
            es_url=user["es_url"],
            es_api_key=user["es_api_key"],
        )
    except Exception as e:
        msg = str(e).lower()
        if "not found" in msg or "404" in msg:
            raise HTTPException(status_code=404, detail=f"Ticket {req.ticket_id} not found")
        raise HTTPException(status_code=500, detail=str(e))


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
