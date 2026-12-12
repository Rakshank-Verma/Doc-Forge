"""Uploads finished PDFs to S3."""
import logging

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from . import config

log = logging.getLogger(__name__)

_s3 = boto3.client(
    "s3",
    region_name=config.AWS_REGION,
    endpoint_url=config.S3_ENDPOINT,
    # Local S3Mock needs path-style URLs (http://host/bucket/key).
    config=Config(s3={"addressing_style": "path"}) if config.S3_ENDPOINT else None,
)


def make_sure_bucket_exists() -> None:
    """Local development only: create the bucket if the S3 emulator doesn't have it yet."""
    if not config.S3_ENDPOINT:
        return  # in production the bucket is created by infrastructure, not by the app
    try:
        _s3.head_bucket(Bucket=config.BUCKET_NAME)
    except ClientError:
        log.info("Creating local bucket %s", config.BUCKET_NAME)
        _s3.create_bucket(Bucket=config.BUCKET_NAME)


def upload_pdf(file_key: str, pdf_bytes: bytes) -> None:
    _s3.put_object(Bucket=config.BUCKET_NAME, Key=file_key, Body=pdf_bytes, ContentType="application/pdf")
