"""PDF worker main loop.

For each job on the queue:
  1. load the document + template from PostgreSQL
  2. shrink images, fill the template, render the PDF
  3. upload the PDF to S3, mark the document "done"
  4. record analytics events and send the webhook

If something fails, the job is retried with exponential backoff. After 3 failed
tries the queue moves it to the dead-letter queue "document-jobs-failed".

Run with:  python -m worker.main
"""
import json
import logging
import signal
import time

from . import database, job_queue, status_cache, storage, webhooks
from .image_tools import prepare_images
from .pdf_renderer import html_to_pdf, render_html
from .retry_policy import is_last_attempt, retry_delay_seconds

log = logging.getLogger("pdf-worker")


class PermanentError(Exception):
    """A failure that retrying can't fix (e.g. missing template or bad data)."""


def process_document(document_id: str) -> None:
    job = database.load_job(document_id)
    if job is None:
        raise PermanentError("Document or its template no longer exists")

    # SQS can deliver the same message twice; doing the work twice would be wasteful.
    if job["status"] == "done":
        log.info("Document %s is already done, skipping duplicate message", document_id)
        return

    tenant_id = job["tenant_id"]
    database.mark_processing(document_id)
    status_cache.save_status(document_id, tenant_id, "processing")

    started = time.monotonic()
    try:
        data = prepare_images(job["data"])
        html = render_html(job["template_html"], data)
    except Exception as error:
        raise PermanentError(f"Could not fill the template: {error}") from error

    pdf_bytes = html_to_pdf(html)
    render_ms = round((time.monotonic() - started) * 1000)

    file_key = f"tenant-{tenant_id}/{document_id}.pdf"
    storage.upload_pdf(file_key, pdf_bytes)

    database.mark_done(document_id, file_key)
    status_cache.save_status(document_id, tenant_id, "done", file_key=file_key)
    database.record_event(tenant_id, "document.rendered", document_id,
                          {"render_ms": render_ms, "size_bytes": len(pdf_bytes)})
    log.info("Document %s done in %s ms (%s bytes)", document_id, render_ms, len(pdf_bytes))

    notify_client(job, "done")


def fail_document(document_id: str, error_message: str) -> None:
    job = database.load_job(document_id)
    tenant_id = database.mark_failed(document_id, error_message)
    if tenant_id is None:
        return
    status_cache.save_status(document_id, tenant_id, "failed", error_message=error_message)
    database.record_event(tenant_id, "document.failed", document_id, {"error": error_message[:300]})
    if job:
        notify_client(job, "failed", error_message)


def notify_client(job: dict, status: str, error_message: str | None = None) -> None:
    if not job["webhook_url"]:
        return
    payload = {
        "event": f"document.{status}",
        "documentId": str(job["id"]),
        "status": status,
        "error": error_message,
    }
    delivered = webhooks.send_webhook(job["webhook_url"], job["webhook_secret"], payload)
    database.record_event(job["tenant_id"], "webhook.sent" if delivered else "webhook.failed",
                          str(job["id"]), {"url": job["webhook_url"]})


def handle_message(message: dict) -> None:
    document_id = json.loads(message["Body"])["documentId"]
    attempt = job_queue.attempt_number(message)
    log.info("Processing document %s (attempt %s)", document_id, attempt)

    try:
        process_document(document_id)
        job_queue.delete_job(message)

    except PermanentError as error:
        log.warning("Document %s failed permanently: %s", document_id, error)
        fail_document(document_id, str(error))
        job_queue.delete_job(message)

    except Exception as error:
        log.exception("Document %s failed on attempt %s", document_id, attempt)
        if is_last_attempt(attempt):
            fail_document(document_id, f"Failed after {attempt} attempts: {error}")
            # We keep the message: the queue moves it to the dead-letter queue for inspection.
        else:
            job_queue.retry_job_later(message, retry_delay_seconds(attempt))


keep_running = True


def stop(*_):
    global keep_running
    log.info("Stop signal received, finishing current jobs")
    keep_running = False


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)

    storage.make_sure_bucket_exists()
    log.info("PDF worker started, waiting for jobs")

    while keep_running:
        try:
            for message in job_queue.receive_jobs():
                handle_message(message)
        except Exception:
            log.exception("Worker loop error, trying again in 5 seconds")
            time.sleep(5)


if __name__ == "__main__":
    main()
