// GET /v1/usage -> how many documents the tenant used this month, by status.
import { Router } from "express";
import { db } from "../clients/database.js";
import { documentsUsedThisMonth } from "../services/quota.js";

export const usageRoutes = Router();

usageRoutes.get("/usage", async (request, response) => {
  const tenant = request.tenant;
  const used = await documentsUsedThisMonth(tenant);

  const byStatus = await db.query(
    `SELECT status, count(*)::int AS count
       FROM documents
      WHERE tenant_id = $1 AND created_at >= date_trunc('month', now())
      GROUP BY status`,
    [tenant.id],
  );

  response.json({
    tenant: tenant.name,
    month: new Date().toISOString().slice(0, 7),
    documentsUsed: used,
    monthlyLimit: tenant.monthlyDocumentLimit,
    remaining: Math.max(0, tenant.monthlyDocumentLimit - used),
    documentsByStatus: Object.fromEntries(byStatus.rows.map((row) => [row.status, row.count])),
  });
});
