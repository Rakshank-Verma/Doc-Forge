"""Reads and updates document jobs in PostgreSQL."""
import json
import logging

import psycopg
from psycopg.rows import dict_row

from . import config

log = logging.getLogger(__name__)
_connection = None


def _db():
    """Returns an open connection, reconnecting if the old one dropped."""
    global _connection
    if _connection is None or _connection.closed:
        _connection = psycopg.connect(config.DATABASE_URL, autocommit=True, row_factory=dict_row)
    return _connection


def load_job(document_id: str) -> dict | None:
    """Everything the worker needs for one document: data, template HTML, webhook details."""
    return _db().execute(
        """
        SELECT d.id, d.tenant_id, d.status, d.data, d.webhook_url,
               t.html AS template_html,
               tn.webhook_secret
          FROM documents d
          JOIN templates t  ON t.tenant_id = d.tenant_id AND t.name = d.template_name
          JOIN tenants   tn ON tn.id = d.tenant_id
         WHERE d.id = %s
        """,
        (document_id,),
    ).fetchone()


def mark_processing(document_id: str) -> None:
    _db().execute(
        "UPDATE documents SET status = 'processing', attempts = attempts + 1, updated_at = now() WHERE id = %s",
        (document_id,),
    )


def mark_done(document_id: str, file_key: str) -> None:
    _db().execute(
        "UPDATE documents SET status = 'done', file_key = %s, error_message = NULL, updated_at = now() WHERE id = %s",
        (file_key, document_id),
    )


def mark_failed(document_id: str, error_message: str) -> int | None:
    """Marks the document as failed. Returns the tenant id (or None if the document doesn't exist)."""
    row = _db().execute(
        """UPDATE documents SET status = 'failed', error_message = %s, updated_at = now()
            WHERE id = %s RETURNING tenant_id""",
        (error_message[:1000], document_id),
    ).fetchone()
    return row["tenant_id"] if row else None


def record_event(tenant_id: int, event_type: str, document_id: str | None = None, details: dict | None = None) -> None:
    """Saves a usage/analytics event. Never raises: analytics must not break a job."""
    try:
        _db().execute(
            "INSERT INTO events (tenant_id, document_id, event_type, details) VALUES (%s, %s, %s, %s)",
            (tenant_id, document_id, event_type, json.dumps(details or {})),
        )
    except Exception:
        log.exception("Could not record event %s", event_type)
