"""Reads document jobs from the SQS queue."""
import boto3

from . import config

_sqs = boto3.client("sqs", region_name=config.AWS_REGION, endpoint_url=config.SQS_ENDPOINT)


def receive_jobs(max_jobs: int = 5) -> list[dict]:
    """Waits up to 10 seconds for new jobs (long polling) and returns them."""
    response = _sqs.receive_message(
        QueueUrl=config.QUEUE_URL,
        MaxNumberOfMessages=max_jobs,
        WaitTimeSeconds=10,
        AttributeNames=["All"],  # includes ApproximateReceiveCount = attempt number
    )
    return response.get("Messages", [])


def attempt_number(message: dict) -> int:
    """How many times this message has been delivered (1 = first try)."""
    return int(message.get("Attributes", {}).get("ApproximateReceiveCount", "1"))


def delete_job(message: dict) -> None:
    """Job finished (or can never succeed): remove it from the queue."""
    _sqs.delete_message(QueueUrl=config.QUEUE_URL, ReceiptHandle=message["ReceiptHandle"])


def retry_job_later(message: dict, delay_seconds: int) -> None:
    """Hide the message for `delay_seconds`; SQS then delivers it again for another try."""
    _sqs.change_message_visibility(
        QueueUrl=config.QUEUE_URL,
        ReceiptHandle=message["ReceiptHandle"],
        VisibilityTimeout=delay_seconds,
    )
