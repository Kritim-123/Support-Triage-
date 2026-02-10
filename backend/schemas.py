from pydantic import BaseModel, Field
from typing import Optional, List, Literal

class TicketCreate(BaseModel):
    ticket_id: Optional[str] = None
    subject: str = Field(..., min_length=1)
    description: str = Field(..., min_length=1)
    customer: Optional[str] = None
    tags: Optional[List[str]] = None

class TicketIn(BaseModel):
    ticket_id: str = Field(..., min_length=1)
    subject: str = Field(..., min_length=1)
    description: str = Field(..., min_length=1)
    customer: Optional[str] = None
    tags: Optional[List[str]] = None

class KBDocIn(BaseModel):
    doc_id: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1)
    text: str = Field(..., min_length=1)

class ResolutionIn(BaseModel):
    resolution_id: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1)
    text: str = Field(..., min_length=1)


class AssignRequest(BaseModel):
    assigned_to: str = Field(..., min_length=1)


class OutcomeRequest(BaseModel):
    outcome: Literal["solved", "escalated", "no_answer"]
    notes: Optional[str] = None
