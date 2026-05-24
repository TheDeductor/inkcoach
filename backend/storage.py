# backend/storage.py
import sqlite3
import os
import uuid
from datetime import datetime, timezone

DB_PATH = os.path.join(os.path.dirname(__file__), 'inkcoach.db')

# Version snapshot interval: don't snapshot on every 2s autosave; every 30s is enough.
VERSION_INTERVAL_SECONDS = 30


def now_iso() -> str:
    """Single timestamp format used everywhere. tz-aware UTC, ISO 8601."""
    return datetime.now(timezone.utc).isoformat()


def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    # MUST be set per-connection — SQLite default is OFF, so ON DELETE CASCADE
    # in the versions table is silently ignored without this.
    conn.execute('PRAGMA foreign_keys = ON')
    return conn


def init_db() -> None:
    """Create tables (idempotent) and enable WAL for better concurrent reads."""
    conn = get_conn()
    try:
        # WAL is persistent — once set, stays set. Good for autosave-heavy apps.
        conn.execute('PRAGMA journal_mode = WAL')
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
                title TEXT DEFAULT 'Untitled',
                content TEXT DEFAULT '',
                word_count INTEGER DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS versions (
                id TEXT PRIMARY KEY,
                document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                content TEXT,
                word_count INTEGER,
                saved_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_versions_doc
                ON versions(document_id, saved_at DESC);

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT
            );
        """)
        conn.commit()
    finally:
        conn.close()


# ── Document CRUD ────────────────────────────────────────────────────────────

def create_document(title: str = 'Untitled') -> dict:
    doc_id = str(uuid.uuid4())
    now = now_iso()
    conn = get_conn()
    try:
        with conn:
            conn.execute(
                "INSERT INTO documents (id, title, content, word_count, created_at, updated_at) "
                "VALUES (?, ?, '', 0, ?, ?)",
                (doc_id, title, now, now),
            )
        row = conn.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
        return dict(row) if row else {}
    finally:
        conn.close()


def save_document(doc_id: str, title: str, content: str, word_count: int) -> dict:
    """Upsert document. Snapshot a version if VERSION_INTERVAL_SECONDS has passed."""
    if not doc_id:
        raise ValueError('save_document: id is required')

    now = now_iso()
    conn = get_conn()
    try:
        with conn:
            existing = conn.execute(
                "SELECT id, created_at FROM documents WHERE id=?", (doc_id,)
            ).fetchone()

            if existing:
                conn.execute(
                    "UPDATE documents SET title=?, content=?, word_count=?, updated_at=? "
                    "WHERE id=?",
                    (title, content, word_count, now, doc_id),
                )
            else:
                conn.execute(
                    "INSERT INTO documents (id, title, content, word_count, created_at, updated_at) "
                    "VALUES (?, ?, ?, ?, ?, ?)",
                    (doc_id, title, content, word_count, now, now),
                )

            # Decide whether to snapshot a version
            last = conn.execute(
                "SELECT saved_at FROM versions WHERE document_id=? "
                "ORDER BY saved_at DESC LIMIT 1",
                (doc_id,),
            ).fetchone()

            should_snapshot = True
            if last:
                try:
                    last_dt = datetime.fromisoformat(last['saved_at'])
                    seconds_since = (datetime.now(timezone.utc) - last_dt).total_seconds()
                    should_snapshot = seconds_since >= VERSION_INTERVAL_SECONDS
                except (TypeError, ValueError):
                    # Old/malformed timestamp — overwrite with a fresh snapshot
                    should_snapshot = True

            if should_snapshot and (content or '').strip():
                conn.execute(
                    "INSERT INTO versions (id, document_id, content, word_count, saved_at) "
                    "VALUES (?, ?, ?, ?, ?)",
                    (str(uuid.uuid4()), doc_id, content, word_count, now),
                )

        row = conn.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
        return dict(row) if row else {}
    finally:
        conn.close()


def load_document(doc_id: str):
    if not doc_id:
        return None
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def list_documents() -> list:
    conn = get_conn()
    try:
        rows = conn.execute(
            "SELECT id, title, word_count, updated_at FROM documents "
            "ORDER BY updated_at DESC"
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def delete_document(doc_id: str) -> bool:
    """Delete document and its versions. Explicit DELETE on versions is a
    safety net in case the FK pragma was somehow not applied."""
    if not doc_id:
        return False
    conn = get_conn()
    try:
        with conn:
            conn.execute("DELETE FROM versions WHERE document_id=?", (doc_id,))
            conn.execute("DELETE FROM documents WHERE id=?", (doc_id,))
        return True
    finally:
        conn.close()


def get_versions(doc_id: str) -> list:
    if not doc_id:
        return []
    conn = get_conn()
    try:
        rows = conn.execute(
            "SELECT id, word_count, saved_at FROM versions "
            "WHERE document_id=? ORDER BY saved_at DESC LIMIT 20",
            (doc_id,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def restore_version(version_id: str):
    """Returns the version row so the caller (React) can put it in the editor.
    The caller is responsible for then calling save_document with the restored
    content — this function does not mutate the documents table."""
    if not version_id:
        return None
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM versions WHERE id=?", (version_id,)).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


# ── Settings ─────────────────────────────────────────────────────────────────

def get_setting(key: str, default=None):
    if not key:
        return default
    conn = get_conn()
    try:
        row = conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        return row['value'] if row else default
    finally:
        conn.close()


def set_setting(key: str, value: str) -> None:
    if not key:
        return
    conn = get_conn()
    try:
        with conn:
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                (key, value),
            )
    finally:
        conn.close()