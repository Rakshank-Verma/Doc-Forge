-- DocForge database schema.
-- Postgres runs every file in this folder (in name order) the first time the container starts.

-- A tenant is one company/customer using DocForge.
CREATE TABLE tenants (
    id                      SERIAL PRIMARY KEY,
    name                    TEXT        NOT NULL,
    monthly_document_limit  INTEGER     NOT NULL DEFAULT 1000,  -- quota
    requests_per_second     INTEGER     NOT NULL DEFAULT 5,     -- rate limit
    webhook_secret          TEXT        NOT NULL,               -- used to sign webhooks
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- API keys. We only store a SHA-256 hash, never the raw key,
-- so a database leak does not leak usable keys.
CREATE TABLE api_keys (
    id          SERIAL PRIMARY KEY,
    tenant_id   INTEGER     NOT NULL REFERENCES tenants(id),
    key_hash    TEXT        NOT NULL UNIQUE,
    label       TEXT,
    revoked     BOOLEAN     NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- HTML templates (Jinja2 syntax) that get turned into PDFs.
CREATE TABLE templates (
    id          SERIAL PRIMARY KEY,
    tenant_id   INTEGER     NOT NULL REFERENCES tenants(id),
    name        TEXT        NOT NULL,
    html        TEXT        NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, name)
);

-- One row per document request. This is the "job" table.
CREATE TABLE documents (
    id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id        INTEGER     NOT NULL REFERENCES tenants(id),
    template_name    TEXT        NOT NULL,
    data             JSONB       NOT NULL,
    status           TEXT        NOT NULL DEFAULT 'queued'
                     CHECK (status IN ('queued', 'processing', 'done', 'failed')),
    idempotency_key  TEXT,                 -- lets clients retry safely
    webhook_url      TEXT,                 -- where we POST when the job finishes
    file_key         TEXT,                 -- S3 key of the finished PDF
    error_message    TEXT,
    attempts         INTEGER     NOT NULL DEFAULT 0,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- the same tenant can't use the same idempotency key twice
    UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX documents_tenant_created_idx ON documents (tenant_id, created_at DESC);

-- Usage / analytics events. Partitioned by month so the table stays fast
-- as it grows, and old months can be dropped cheaply.
CREATE TABLE events (
    id           BIGSERIAL,
    tenant_id    INTEGER     NOT NULL,
    document_id  UUID,
    event_type   TEXT        NOT NULL,   -- e.g. document.requested, document.rendered
    details      JSONB       NOT NULL DEFAULT '{}',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE INDEX events_tenant_created_idx ON events (tenant_id, created_at);

-- Catches any event that has no monthly partition yet.
CREATE TABLE events_default PARTITION OF events DEFAULT;

-- Creates the partition for one month, e.g. events_2026_12.
CREATE OR REPLACE FUNCTION create_events_partition(month_start DATE) RETURNS void AS $$
DECLARE
    partition_name TEXT := 'events_' || to_char(month_start, 'YYYY_MM');
BEGIN
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS %I PARTITION OF events FOR VALUES FROM (%L) TO (%L)',
        partition_name, month_start, (month_start + INTERVAL '1 month')::date
    );
END;
$$ LANGUAGE plpgsql;

-- Create partitions for this month and next month.
SELECT create_events_partition(date_trunc('month', now())::date);
SELECT create_events_partition((date_trunc('month', now()) + INTERVAL '1 month')::date);
