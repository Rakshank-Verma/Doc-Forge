"""All settings come from environment variables (see .env.example at the project root)."""
import os


def _required(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f"Missing environment variable: {name}")
    return value


DATABASE_URL = _required("DATABASE_URL")
REDIS_URL = _required("REDIS_URL")

AWS_REGION = os.environ.get("AWS_REGION", "us-east-1")
QUEUE_URL = _required("QUEUE_URL")
BUCKET_NAME = _required("BUCKET_NAME")

# Only set locally, to point boto3 at ElasticMQ / S3Mock instead of real AWS.
SQS_ENDPOINT = os.environ.get("SQS_ENDPOINT") or None
S3_ENDPOINT = os.environ.get("S3_ENDPOINT") or None
