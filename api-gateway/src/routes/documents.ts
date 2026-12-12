// POST /v1/documents      -> ask for a new PDF (returns 202 + job id right away)
// GET  /v1/documents/:id  -> check the job status and get a download link when done
import { Router } from "express";
import { z } from "zod";
import { db } from "../clients/database.js";
import { redis } from "../clients/redis.js";
import { sendDocumentJob } from "../clients/queue.js";
import { createDownloadLink } from "../clients/storage.js";
import { recordEvent } from "../services/events.js";
import { reserveOneDocument, releaseOneDocument } from "../services/quota.js";
import { documentStatusKey } from "../utils/redis-keys.js";
import type { DocumentStatus } from "../types.js";

// What a valid POST /v1/documents body looks like. Anything else gets a 400.
const createDocumentBody = z.strictObject({
  template: z.string().min(1).max(100),
  data: z.record(z.string(), z.unknown()),
  webhookUrl: z.string().regex(/^https?:\/\//, "must start with http:// or https://").max(2000).optional(),
});

const documentId = z.uuid();

// What we send back to the client about a document.
interface DocumentInfo {
  id: string;
  status: DocumentStatus;
  fileKey: string | null;
  errorMessage: string | null;
}

async function findByIdempotencyKey(tenantId: number, key: string): Promise<DocumentInfo | null> {
  const result = await db.query(
    `SELECT id, status, file_key, error_message FROM documents WHERE tenant_id = $1 AND idempotency_key = $2`,
    [tenantId, key],
  );
  return result.rowCount === 0 ? null : rowToDocumentInfo(result.rows[0]);
}

function rowToDocumentInfo(row: any): DocumentInfo {
  return { id: row.id, status: row.status, fileKey: row.file_key, errorMessage: row.error_message };
}

async function toResponse(document: DocumentInfo) {
  return {
    id: document.id,
    status: document.status,
    statusUrl: `/v1/documents/${document.id}`,
    downloadUrl: document.status === "done" && document.fileKey ? await createDownloadLink(document.fileKey) : undefined,
    error: document.status === "failed" ? document.errorMessage : undefined,
  };
}

export const documentRoutes = Router();

documentRoutes.post("/documents", async (request, response) => {
  const tenant = request.tenant;

  // 0. Validate the request body.
  const body = createDocumentBody.safeParse(request.body);
  if (!body.success) {
    const problems = body.error.issues.map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`);
    return response.status(400).json({ error: "Invalid request body", problems });
  }
  const { template, data, webhookUrl } = body.data;

  const idempotencyKey = request.get("idempotency-key");
  const key = idempotencyKey ? idempotencyKey : null;

  // 1. Seen this idempotency key before? Return the original job instead of making a duplicate.
  if (key) {
    const existing = await findByIdempotencyKey(tenant.id, key);
    if (existing) return response.status(200).json(await toResponse(existing));
  }

  // 2. The template must exist for this tenant.
  const templateResult = await db.query(`SELECT 1 FROM templates WHERE tenant_id = $1 AND name = $2`, [
    tenant.id,
    template,
  ]);
  if (templateResult.rowCount === 0) {
    return response.status(404).json({ error: `Template '${template}' not found` });
  }

  // 3. Check the monthly quota.
  if (!(await reserveOneDocument(tenant))) {
    return response.status(429).json({ error: "Monthly document limit reached", limit: tenant.monthlyDocumentLimit });
  }

  // 4. Save the job. ON CONFLICT handles two requests racing with the same idempotency key.
  const inserted = await db.query(
    `INSERT INTO documents (tenant_id, template_name, data, idempotency_key, webhook_url)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (tenant_id, idempotency_key) DO NOTHING
     RETURNING id, status, file_key, error_message`,
    [tenant.id, template, JSON.stringify(data), key, webhookUrl ?? null],
  );
  if (inserted.rowCount === 0) {
    await releaseOneDocument(tenant);
    const existing = await findByIdempotencyKey(tenant.id, key!);
    return response.status(200).json(await toResponse(existing!));
  }
  const document = rowToDocumentInfo(inserted.rows[0]);

  // 5. Put the job on the queue for the Python worker.
  try {
    await sendDocumentJob(document.id);
  } catch (error) {
    console.error("Could not queue document job", error);
    await db.query(
      `UPDATE documents SET status = 'failed', error_message = 'Could not queue job', updated_at = now() WHERE id = $1`,
      [document.id],
    );
    await releaseOneDocument(tenant);
    return response.status(503).json({ error: "Queue unavailable, please retry" });
  }

  await recordEvent(tenant.id, "document.requested", document.id, { template });
  response.status(202).json(await toResponse(document));
});

documentRoutes.get("/documents/:id", async (request, response) => {
  const tenant = request.tenant;
  const id = request.params.id;

  if (!documentId.safeParse(id).success) {
    return response.status(400).json({ error: "Document id must be a UUID" });
  }

  // 1. Fast path: the worker keeps the latest status in Redis.
  const cached = await redis.get(documentStatusKey(id));
  if (cached) {
    const status = JSON.parse(cached);
    if (status.tenantId === tenant.id) {
      return response.json(
        await toResponse({ id, status: status.status, fileKey: status.fileKey, errorMessage: status.errorMessage }),
      );
    }
  }

  // 2. Fall back to PostgreSQL (the source of truth).
  const result = await db.query(
    `SELECT id, status, file_key, error_message FROM documents WHERE id = $1 AND tenant_id = $2`,
    [id, tenant.id],
  );
  if (result.rowCount === 0) {
    return response.status(404).json({ error: "Document not found" });
  }
  response.json(await toResponse(rowToDocumentInfo(result.rows[0])));
});
