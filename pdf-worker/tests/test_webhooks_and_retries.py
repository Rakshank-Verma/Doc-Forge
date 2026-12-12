import hashlib
import hmac

from worker.retry_policy import is_last_attempt, retry_delay_seconds
from worker.webhooks import sign_payload


def test_signature_matches_standard_hmac_sha256():
    body = b'{"documentId": "abc"}'
    expected = hmac.new(b"secret", body, hashlib.sha256).hexdigest()
    assert sign_payload(body, "secret") == expected


def test_retry_delays_double_and_are_capped():
    assert [retry_delay_seconds(n) for n in (1, 2, 3)] == [30, 60, 120]
    assert retry_delay_seconds(20) == 15 * 60


def test_third_attempt_is_the_last():
    assert not is_last_attempt(2)
    assert is_last_attempt(3)
