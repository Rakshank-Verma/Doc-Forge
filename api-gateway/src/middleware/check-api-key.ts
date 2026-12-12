// Runs before every /v1 route: finds the tenant that owns the API key.
import type { NextFunction, Request, Response } from "express";
import { db } from "../clients/database.js";
import { hashApiKey } from "../utils/api-key.js";

export async function checkApiKey(request: Request, response: Response, next: NextFunction) {
  const apiKey = request.headers["x-api-key"];

  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    return response.status(401).json({ error: "Missing x-api-key header" });
  }

  const result = await db.query(
    `SELECT t.id, t.name, t.monthly_document_limit, t.requests_per_second
       FROM api_keys k
       JOIN tenants t ON t.id = k.tenant_id
      WHERE k.key_hash = $1 AND k.revoked = false`,
    [hashApiKey(apiKey)],
  );

  if (result.rowCount === 0) {
    return response.status(401).json({ error: "Invalid API key" });
  }

  const row = result.rows[0];
  request.tenant = {
    id: row.id,
    name: row.name,
    monthlyDocumentLimit: row.monthly_document_limit,
    requestsPerSecond: row.requests_per_second,
  };
  next(); // key is valid: continue to the next middleware / route
}
