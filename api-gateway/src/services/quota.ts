// Monthly document quota per tenant, counted in Redis.
import { redis } from "../clients/redis.js";
import type { Tenant } from "../types.js";
import { monthlyQuotaKey } from "../utils/redis-keys.js";

const FORTY_DAYS_IN_SECONDS = 40 * 24 * 60 * 60;

// Reserves one document from this month's quota.
// Returns false (and reserves nothing) if the tenant is already at the limit.
export async function reserveOneDocument(tenant: Tenant): Promise<boolean> {
  const key = monthlyQuotaKey(tenant.id, new Date());

  // INCR is atomic, so two parallel requests can't both take the last slot.
  const usedThisMonth = await redis.incr(key);
  if (usedThisMonth === 1) {
    await redis.expire(key, FORTY_DAYS_IN_SECONDS); // old months clean themselves up
  }

  if (usedThisMonth > tenant.monthlyDocumentLimit) {
    await redis.decr(key);
    return false;
  }
  return true;
}

// Gives a reserved document back (e.g. the request failed after reserving).
export async function releaseOneDocument(tenant: Tenant): Promise<void> {
  await redis.decr(monthlyQuotaKey(tenant.id, new Date()));
}

export async function documentsUsedThisMonth(tenant: Tenant): Promise<number> {
  const value = await redis.get(monthlyQuotaKey(tenant.id, new Date()));
  return Number(value ?? 0);
}
