"""When and how often a failed job is retried."""

# Must match maxReceiveCount in local-aws/elasticmq.conf (and the SQS redrive policy on AWS).
# After this many tries the queue moves the job to the dead-letter queue "document-jobs-failed".
MAX_ATTEMPTS = 3


def retry_delay_seconds(attempt: int) -> int:
    """Exponential backoff: 30s after the 1st failure, 60s after the 2nd, ... capped at 15 minutes."""
    return min(30 * 2 ** (attempt - 1), 15 * 60)


def is_last_attempt(attempt: int) -> bool:
    return attempt >= MAX_ATTEMPTS
