import hashlib
import secrets
import sqlite3
from pathlib import Path
import os
from pathlib import Path

DB_PATH = (
    Path("/tmp/chef_app.db")
    if os.environ.get("VERCEL")
    else Path(__file__).resolve().parent / "chef_app.db"
)


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS threads (
                id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                thread_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (thread_id) REFERENCES threads (id) ON DELETE CASCADE
            );
            """
        )


def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000
    ).hex()
    return digest, salt


def create_user(email: str, password: str) -> int:
    email = email.strip().lower()
    pw_hash, salt = hash_password(password)
    with get_conn() as conn:
        cur = conn.execute(
            "INSERT INTO users (email, password_hash, salt) VALUES (?, ?, ?)",
            (email, pw_hash, salt),
        )
        return cur.lastrowid


def authenticate_user(email: str, password: str) -> int | None:
    email = email.strip().lower()
    with get_conn() as conn:
        row = conn.execute(
            "SELECT id, password_hash, salt FROM users WHERE email = ?", (email,)
        ).fetchone()
    if not row:
        return None
    pw_hash, _ = hash_password(password, row["salt"])
    return row["id"] if secrets.compare_digest(pw_hash, row["password_hash"]) else None


def create_session(user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO sessions (token, user_id) VALUES (?, ?)", (token, user_id)
        )
    return token


def get_user_by_token(token: str) -> dict | None:
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT u.id, u.email
            FROM sessions s
            JOIN users u ON s.user_id = u.id
            WHERE s.token = ?
            """,
            (token,),
        ).fetchone()
    return dict(row) if row else None


def ensure_thread(thread_id: str, user_id: int, first_message: str) -> None:
    title = (first_message.strip()[:42] + "…") if len(first_message.strip()) > 42 else first_message.strip()
    title = title or "Fridge photo chat"
    with get_conn() as conn:
        existing = conn.execute(
            "SELECT id, user_id FROM threads WHERE id = ?", (thread_id,)
        ).fetchone()
        if not existing:
            conn.execute(
                "INSERT INTO threads (id, user_id, title) VALUES (?, ?, ?)",
                (thread_id, user_id, title),
            )
        elif existing["user_id"] == user_id:
            conn.execute(
                "UPDATE threads SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (thread_id,),
            )


def save_message(thread_id: str, role: str, content: str) -> None:
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO messages (thread_id, role, content) VALUES (?, ?, ?)",
            (thread_id, role, content),
        )


def list_threads(user_id: int) -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, title, updated_at FROM threads WHERE user_id = ? ORDER BY updated_at DESC",
            (user_id,),
        ).fetchall()
    return [dict(r) for r in rows]


def get_thread_messages(thread_id: str, user_id: int) -> list[dict]:
    with get_conn() as conn:
        owner = conn.execute(
            "SELECT user_id FROM threads WHERE id = ?", (thread_id,)
        ).fetchone()
        if not owner or owner["user_id"] != user_id:
            return []
        rows = conn.execute(
            "SELECT role, content, created_at FROM messages WHERE thread_id = ? ORDER BY id ASC",
            (thread_id,),
        ).fetchall()
    return [dict(r) for r in rows]