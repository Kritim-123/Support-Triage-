from fastapi import Request, HTTPException
from database import get_user_by_session
from elastic_client import get_client


def get_current_user(request: Request) -> dict:
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Authorization header")
    token = auth[7:]
    user = get_user_by_session(token)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired session")
    return user


def get_es_client(request: Request):
    user = get_current_user(request)
    return get_client(user["es_url"], user["es_api_key"])


def require_admin(request: Request) -> dict:
    user = get_current_user(request)
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin role required")
    return user


def require_employee(request: Request) -> dict:
    user = get_current_user(request)
    if user.get("role") != "employee":
        raise HTTPException(status_code=403, detail="Employee role required")
    return user
