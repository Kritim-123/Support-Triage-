from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from typing import List, Optional
import uuid
from datetime import datetime, timezone
from pydantic import BaseModel
from elastic_client import get_client 
from schemas import TicketIn, KBDocIn, ResolutionIn, TicketCreate
from ingest import bulk_upsert
from agent import triage_ticket

app = FastAPI(title="Support Triage Data API")

# Allow React dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.post("/api/tickets")
def create_ticket(req: TicketCreate):
    client = get_client()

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
def run_triage(req: RunTriageReq):
    try:
        return triage_ticket(req.ticket_id, force=req.force)
    except Exception as e:
        msg = str(e).lower()
        if "not found" in msg or "404" in msg:
            raise HTTPException(status_code=404, detail=f"Ticket {req.ticket_id} not found")
        raise HTTPException(status_code=500, detail=str(e))
@app.get("/health")
def health():
    return {"ok": True}

@app.post("/api/import/tickets")
def import_tickets(items: List[TicketIn]):
    client = get_client()
    success, errors = bulk_upsert(client, "tickets", [i.model_dump() for i in items])
    return {"kind": "tickets", "received": len(items), "success": success, "errors": errors}

@app.post("/api/import/kb_docs")
def import_kb_docs(items: List[KBDocIn]):
    client = get_client()
    success, errors = bulk_upsert(client, "kb_docs", [i.model_dump() for i in items])
    return {"kind": "kb_docs", "received": len(items), "success": success, "errors": errors}

@app.post("/api/import/resolutions")
def import_resolutions(items: List[ResolutionIn]):
    client = get_client()
    success, errors = bulk_upsert(client, "resolutions", [i.model_dump() for i in items])
    return {"kind": "resolutions", "received": len(items), "success": success, "errors": errors}
