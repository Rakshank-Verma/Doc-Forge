// Records usage/analytics events (e.g. "document.requested") in PostgreSQL.
import { db } from "../clients/database.js";

export async function recordEvent(
  tenantId: number,
  eventType: string,
  documentId: string | null = null,
  details: Record<string, unknown> = {},
): Promise<void> {
  try {
    await db.query(
      `INSERT INTO events (tenant_id, document_id, event_type, details) VALUES ($1, $2, $3, $4)`,
      [tenantId, documentId, eventType, JSON.stringify(details)],
    );
  } catch (error) {
    // Analytics must never break the main request, so we only log the problem.
    console.error("Could not record event", eventType, error);
  }
}
