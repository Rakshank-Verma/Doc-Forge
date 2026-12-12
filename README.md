# DocForge — Document Generation API Platform

DocForge is a multi-tenant API that turns **templates + JSON data into PDFs** (invoices, contracts, certificates, reports).
Clients send a request, get a job id back immediately, and receive a download link or a signed webhook once the PDF is ready.

**Stack:** TypeScript (Express) · Python · PostgreSQL · Redis · AWS SQS · AWS S3 · Docker

## How it works

```mermaid
flowchart LR
    Client -->|POST /v1/documents| Gateway[API Gateway<br/>TypeScript / Express]
    Gateway -->|API key, rate limit, quota| Redis[(Redis)]
    Gateway -->|save job| Postgres[(PostgreSQL)]
    Gateway -->|queue job| SQS[[SQS queue]]
    SQS --> Worker[PDF Worker<br/>Python]
    SQS -. after 3 failures .-> DLQ[[Dead-letter queue]]
    Worker -->|HTML to PDF| S3[(S3)]
    Worker -->|status + events| Postgres
    Worker -->|status cache| Redis
    Worker -->|signed webhook| Client
```

1. **Client** calls `POST /v1/documents` with an API key.
2. **API gateway** checks the key, the rate limit and the monthly quota, saves the job in PostgreSQL,
   puts it on the SQS queue and answers `202 Accepted` right away.
3. **PDF worker** takes the job, shrinks any logo image, fills the HTML template, renders the PDF and uploads it to S3.
4. The client either polls `GET /v1/documents/:id` (served from the Redis cache) or gets a **webhook**.
5. Every step writes an **event** to PostgreSQL for usage analytics.

## Folder guide

```
docforge/
├── api-gateway/              TypeScript REST API
│   └── src/
│       ├── server.ts         starts the server
│       ├── app.ts            the Express app: middleware, routes, error handling
│       ├── config.ts         reads environment variables
│       ├── clients/          connections: database, redis, queue (SQS), storage (S3)
│       ├── middleware/       check-api-key.ts, rate-limit.ts (run before every /v1 route), log-requests.ts
│       ├── routes/           documents.ts, usage.ts, health.ts
│       ├── services/         quota.ts, events.ts
│       └── utils/            small helpers + their unit tests
├── pdf-worker/               Python background worker
│   ├── worker/
│   │   ├── main.py           the job loop: process, retry, fail
│   │   ├── pdf_renderer.py   template -> HTML -> PDF
│   │   ├── image_tools.py    logo resizing
│   │   ├── webhooks.py       signed webhook delivery
│   │   ├── retry_policy.py   backoff + max attempts
│   │   ├── job_queue.py      SQS
│   │   ├── storage.py        S3
│   │   ├── database.py       PostgreSQL
│   │   └── status_cache.py   Redis
│   └── tests/
├── database/                 SQL run on first start: tables, then demo data
├── local-aws/                config for the local SQS stand-in
├── scripts/                  try-it scripts
└── docker-compose.yml        runs everything locally
```

## Run it locally

You need Docker. Then:

```bash
docker compose up --build
```

This starts PostgreSQL, Redis, the API gateway (port 3000) and the PDF worker. AWS is replaced locally by two free
emulators, **ElasticMQ** (SQS) and **S3Mock** (S3), so no AWS account is needed.

Try it in a second terminal:

```bash
./scripts/create-demo-invoice.sh     # creates invoice.pdf end to end
./scripts/test-rate-limit.sh         # shows 429s once the rate limit kicks in
```

Demo API key: `df_demo_key_change_me` (created by `database/02-demo-data.sql`).

To run more workers in parallel: `docker compose up --scale pdf-worker=3`.

## API

| Method | Path | What it does |
|---|---|---|
| `POST` | `/v1/documents` | Queue a new PDF. Body: `{ "template": "invoice", "data": {...}, "webhookUrl": "https://..." }`. Optional header `Idempotency-Key`. Returns `202` with the job id. |
| `GET` | `/v1/documents/:id` | Job status. When `done`, includes a `downloadUrl` valid for 15 minutes. |
| `GET` | `/v1/usage` | Documents used this month, the limit, and counts by status. |
| `GET` | `/health` | Health check (no API key needed). |

All `/v1` routes need the header `x-api-key`.

To add a logo, send it as base64 in `data.logo_base64`; the worker resizes it and passes it to the template as `logo_data_uri`.

## Key design decisions

**Queue instead of rendering inside the request.** Rendering a PDF can take seconds. Queuing keeps API responses fast
and steady, and workers can be scaled on queue length.

**Request validation with zod.** Every request body is checked against a schema
(`routes/documents.ts`); invalid input gets a `400` listing each problem, before anything touches the database.

**API keys are stored hashed.** Only the SHA-256 hash is in the database, so a database leak doesn't leak usable keys.

**Token-bucket rate limiting in Redis** (`middleware/rate-limit.ts`). Each tenant gets a bucket of tokens that refills
every second; each request uses one. It runs as a Lua script inside Redis, so it is atomic and works across many
gateway instances.

**Monthly quotas** (`services/quota.ts`). A Redis counter per tenant per month, incremented atomically with `INCR`.

**Idempotency keys.** Clients and queues retry. A unique `(tenant_id, idempotency_key)` constraint makes sure a
retried request returns the original job instead of creating and billing a duplicate.

**Retries and a dead-letter queue** (`worker/retry_policy.py`). A failed job is retried after 30s, then 60s.
After 3 attempts SQS moves it to `document-jobs-failed` for inspection. Errors that retrying can't fix
(missing template, bad data) fail immediately.

**Signed webhooks** (`worker/webhooks.py`). Each webhook carries `X-DocForge-Signature: sha256=<hmac>`, computed
from the body with the tenant's secret.

**Events table partitioned by month.** Usage events grow fast; monthly partitions keep queries quick and let
old months be dropped instantly.

**No network access while rendering.** Templates come from clients, so the PDF engine only accepts embedded
`data:` images and never downloads URLs. This blocks server-side request forgery (SSRF).

**User data is HTML-escaped** in templates (Jinja2 autoescape), so data can't inject HTML into documents.

## Verifying webhooks (client side)

```python
import hashlib, hmac

def is_from_docforge(raw_body: bytes, signature_header: str, secret: str) -> bool:
    expected = "sha256=" + hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature_header)
```

## Tests

```bash
cd api-gateway && npm install && npm test
cd pdf-worker && pip install -r requirements-dev.txt && python -m pytest
```

## Roadmap

- [ ] Next.js dashboard (server-side rendered) for usage, p95 render time and failure rate
- [ ] JWT login for the dashboard
- [ ] Daily usage rollups from the events table (background job)
- [ ] GitHub Actions CI/CD: run tests, build images, push to ECR, deploy to ECS Fargate
- [ ] Load test with k6 and publish the results here
- [ ] Block webhook URLs that point to private/internal IP addresses
