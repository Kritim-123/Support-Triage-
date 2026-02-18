import sqlite3
import uuid
import os
import hashlib
import base64
from datetime import datetime, timezone, timedelta
from pathlib import Path
from cryptography.fernet import Fernet

DB_PATH = Path(__file__).resolve().parent / "app.db"
SESSION_LIFETIME_DAYS = 30

# ---------------------------------------------------------------------------
# Encryption for ES credentials at rest (Fernet / AES-128-CBC)
#
# Production: set the ENCRYPTION_KEY env var to any secret string.
#             A stable Fernet key is derived via PBKDF2 so the same env var
#             always produces the same key — safe across redeploys.
#
# Local dev:  if ENCRYPTION_KEY is not set, a key is auto-generated and
#             persisted to .encryption_key so the hackathon demo just works.
# ---------------------------------------------------------------------------
_KEY_FILE = Path(__file__).resolve().parent / ".encryption_key"
_SALT = b"support-triage-agent-v1"  # fixed salt; env var provides the entropy

_fernet_instance: Fernet | None = None


def _get_fernet() -> Fernet:
    global _fernet_instance
    if _fernet_instance is not None:
        return _fernet_instance

    env_key = os.environ.get("ENCRYPTION_KEY")
    if env_key:
        # Derive a deterministic 32-byte key from the env var via PBKDF2
        derived = hashlib.pbkdf2_hmac("sha256", env_key.encode(), _SALT, 480_000)
        fernet_key = base64.urlsafe_b64encode(derived)
        _fernet_instance = Fernet(fernet_key)
    else:
        # Local dev fallback — auto-generate and persist to file
        print(
            "WARNING: ENCRYPTION_KEY env var not set. "
            "Using auto-generated file key (.encryption_key). "
            "Set ENCRYPTION_KEY in production."
        )
        if _KEY_FILE.exists():
            fernet_key = _KEY_FILE.read_bytes().strip()
        else:
            fernet_key = Fernet.generate_key()
            _KEY_FILE.write_bytes(fernet_key)
        _fernet_instance = Fernet(fernet_key)

    return _fernet_instance


def _encrypt(value: str) -> str:
    return _get_fernet().encrypt(value.encode()).decode()


def _decrypt(value: str) -> str:
    return _get_fernet().decrypt(value.encode()).decode()


def _connect():
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def init_db():
    conn = _connect()
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            name       TEXT    NOT NULL,
            email      TEXT    NOT NULL UNIQUE,
            role       TEXT    NOT NULL DEFAULT 'employee',
            es_url     TEXT    NOT NULL,
            es_api_key TEXT    NOT NULL,
            slack_bot_token TEXT,
            slack_signing_secret TEXT,
            slack_channel_id TEXT,
            slack_user_id TEXT,
            slack_team_id TEXT,
            created_at TEXT    NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token      TEXT PRIMARY KEY,
            user_id    INTEGER NOT NULL REFERENCES users(id),
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL
        );
    """)
    # Migration: add role column to existing databases
    try:
        conn.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'employee'")
    except sqlite3.OperationalError:
        pass  # column already exists
    # Migrations for Slack fields
    try:
        conn.execute("ALTER TABLE users ADD COLUMN slack_bot_token TEXT")
    except sqlite3.OperationalError:
        pass
    try:
        conn.execute("ALTER TABLE users ADD COLUMN slack_signing_secret TEXT")
    except sqlite3.OperationalError:
        pass
    try:
        conn.execute("ALTER TABLE users ADD COLUMN slack_channel_id TEXT")
    except sqlite3.OperationalError:
        pass
    try:
        conn.execute("ALTER TABLE users ADD COLUMN slack_user_id TEXT")
    except sqlite3.OperationalError:
        pass
    try:
        conn.execute("ALTER TABLE users ADD COLUMN slack_team_id TEXT")
    except sqlite3.OperationalError:
        pass
    # Migration: add mode column
    try:
        conn.execute("ALTER TABLE users ADD COLUMN mode TEXT NOT NULL DEFAULT 'web'")
    except sqlite3.OperationalError:
        pass
    try:
        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_users_slack_identity
            ON users(slack_team_id, slack_user_id)
            WHERE slack_team_id IS NOT NULL AND slack_user_id IS NOT NULL
            """
        )
    except sqlite3.IntegrityError:
        # Existing duplicate mappings in old data can block index creation.
        # App can still run; admin should clean duplicates.
        pass
    conn.commit()
    conn.close()


def upsert_user(
    name: str,
    email: str,
    es_url: str,
    es_api_key: str,
    role: str = "employee",
    mode: str = "web",
    slack_bot_token: str | None = None,
    slack_signing_secret: str | None = None,
    slack_channel_id: str | None = None,
    slack_user_id: str | None = None,
    slack_team_id: str | None = None,
) -> dict:
    if role not in ("admin", "employee"):
        raise ValueError(f"Invalid role: {role!r}. Must be 'admin' or 'employee'.")
    if mode not in ("web", "slack"):
        raise ValueError(f"Invalid mode: {mode!r}. Must be 'web' or 'slack'.")
    conn = _connect()
    now = datetime.now(timezone.utc).isoformat()
    enc_url = _encrypt(es_url)
    enc_key = _encrypt(es_api_key)
    enc_slack_token = _encrypt(slack_bot_token) if slack_bot_token else None
    enc_signing_secret = _encrypt(slack_signing_secret) if slack_signing_secret else None
    cur = conn.execute("SELECT id FROM users WHERE email = ?", (email,))
    row = cur.fetchone()
    if row:
        conn.execute(
            "UPDATE users SET name=?, role=?, mode=?, es_url=?, es_api_key=?, slack_bot_token=?, slack_signing_secret=?, slack_channel_id=?, slack_user_id=?, slack_team_id=?, created_at=? WHERE email=?",
            (name, role, mode, enc_url, enc_key, enc_slack_token, enc_signing_secret, slack_channel_id, slack_user_id, slack_team_id, now, email),
        )
        user_id = row["id"]
    else:
        cur = conn.execute(
            "INSERT INTO users (name, email, role, mode, es_url, es_api_key, slack_bot_token, slack_signing_secret, slack_channel_id, slack_user_id, slack_team_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (name, email, role, mode, enc_url, enc_key, enc_slack_token, enc_signing_secret, slack_channel_id, slack_user_id, slack_team_id, now),
        )
        user_id = cur.lastrowid
    conn.commit()
    user = _fetch_user(conn, user_id)
    conn.close()
    return user


def _fetch_user(conn, user_id: int) -> dict:
    """Fetch a user row and decrypt ES credentials."""
    row = dict(conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone())
    row["es_url"] = _decrypt(row["es_url"])
    row["es_api_key"] = _decrypt(row["es_api_key"])
    if row.get("slack_bot_token"):
        row["slack_bot_token"] = _decrypt(row["slack_bot_token"])
    if row.get("slack_signing_secret"):
        row["slack_signing_secret"] = _decrypt(row["slack_signing_secret"])
    return row


def create_session(user_id: int) -> str:
    conn = _connect()
    token = uuid.uuid4().hex
    now = datetime.now(timezone.utc)
    expires = now + timedelta(days=SESSION_LIFETIME_DAYS)
    conn.execute(
        "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        (token, user_id, now.isoformat(), expires.isoformat()),
    )
    conn.commit()
    conn.close()
    return token


def get_user_by_session(token: str) -> dict | None:
    conn = _connect()
    row = conn.execute(
        """
        SELECT u.* FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token = ? AND s.expires_at > ?
        """,
        (token, datetime.now(timezone.utc).isoformat()),
    ).fetchone()
    conn.close()
    if not row:
        return None
    user = dict(row)
    user["es_url"] = _decrypt(user["es_url"])
    user["es_api_key"] = _decrypt(user["es_api_key"])
    if user.get("slack_bot_token"):
        user["slack_bot_token"] = _decrypt(user["slack_bot_token"])
    if user.get("slack_signing_secret"):
        user["slack_signing_secret"] = _decrypt(user["slack_signing_secret"])
    return user


def get_slack_enabled_users() -> list[dict]:
    conn = _connect()
    rows = conn.execute(
        "SELECT * FROM users WHERE mode = 'slack' AND slack_bot_token IS NOT NULL AND slack_signing_secret IS NOT NULL"
    ).fetchall()
    conn.close()
    users = []
    for row in rows:
        user = dict(row)
        user["es_url"] = _decrypt(user["es_url"])
        user["es_api_key"] = _decrypt(user["es_api_key"])
        user["slack_bot_token"] = _decrypt(user["slack_bot_token"])
        user["slack_signing_secret"] = _decrypt(user["slack_signing_secret"])
        users.append(user)
    return users


def get_user_by_slack_channel(channel_id: str) -> dict | None:
    conn = _connect()
    row = conn.execute(
        "SELECT * FROM users WHERE slack_channel_id = ?",
        (channel_id,),
    ).fetchone()
    conn.close()
    if not row:
        return None
    user = dict(row)
    user["es_url"] = _decrypt(user["es_url"])
    user["es_api_key"] = _decrypt(user["es_api_key"])
    if user.get("slack_bot_token"):
        user["slack_bot_token"] = _decrypt(user["slack_bot_token"])
    return user


def get_user_by_slack_identity(team_id: str, user_id: str) -> dict | None:
    conn = _connect()
    try:
        row = conn.execute(
            "SELECT * FROM users WHERE slack_team_id = ? AND slack_user_id = ?",
            (team_id, user_id),
        ).fetchone()
    except sqlite3.OperationalError:
        # Backward compatibility for databases before slack identity migration.
        row = None
    conn.close()
    if not row:
        return None
    user = dict(row)
    user["es_url"] = _decrypt(user["es_url"])
    user["es_api_key"] = _decrypt(user["es_api_key"])
    if user.get("slack_bot_token"):
        user["slack_bot_token"] = _decrypt(user["slack_bot_token"])
    return user


def delete_session(token: str):
    conn = _connect()
    conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
    conn.commit()
    conn.close()
