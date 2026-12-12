// GET /health -> used by Docker / AWS load balancers to check the service is alive.
import { Router } from "express";
import { db } from "../clients/database.js";
import { redis } from "../clients/redis.js";

export const healthRoutes = Router();

healthRoutes.get("/health", async (_request, response) => {
  try {
    await db.query("SELECT 1");
    await redis.ping();
    response.json({ status: "ok" });
  } catch {
    response.status(503).json({ status: "unhealthy" });
  }
});
