"""Keeps the latest job status in Redis, so GET /v1/documents/:id is fast.

The key format must match api-gateway/src/utils/redis-keys.ts.
"""
import json
import logging

import redis

from . import config

log = logging.getLogger(__name__)
_redis = redis.Redis.from_url(config.REDIS_URL)

ONE_HOUR = 60 * 60


def save_status(document_id: str, tenant_id: int, status: str, file_key: str | None = None,
                error_message: str | None = None) -> None:
    value = {"tenantId": tenant_id, "status": status, "fileKey": file_key, "errorMessage": error_message}
    try:
        _redis.set(f"document-status:{document_id}", json.dumps(value), ex=ONE_HOUR)
    except redis.RedisError:
        # The cache is optional: the API falls back to PostgreSQL.
        log.exception("Could not update status cache for %s", document_id)
