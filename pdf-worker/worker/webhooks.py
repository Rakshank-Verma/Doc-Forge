"""Notifies the client's server when a document is finished.

Every webhook is signed with HMAC-SHA256 using the tenant's secret, so the client
can check the request really came from DocForge (see README: "Verifying webhooks").
"""
import hashlib
import hmac
import json
import logging
import time

import requests

log = logging.getLogger(__name__)


def sign_payload(body: bytes, secret: str) -> str:
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def send_webhook(url: str, secret: str, payload: dict, attempts: int = 3) -> bool:
    """POSTs the payload, retrying with backoff (2s, 4s). Returns True if the client accepted it."""
    body = json.dumps(payload).encode()
    headers = {
        "Content-Type": "application/json",
        "X-DocForge-Signature": "sha256=" + sign_payload(body, secret),
    }

    for attempt in range(1, attempts + 1):
        try:
            response = requests.post(url, data=body, headers=headers, timeout=5)
            if response.ok:
                return True
            log.warning("Webhook to %s returned %s (attempt %s)", url, response.status_code, attempt)
        except requests.RequestException as error:
            log.warning("Webhook to %s failed: %s (attempt %s)", url, error, attempt)

        if attempt < attempts:
            time.sleep(2 ** attempt)
    return False
