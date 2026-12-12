// All Redis key names live here, so they are easy to find and stay consistent.

// e.g. "quota:1:2026-12" = documents tenant 1 created in December 2026
export function monthlyQuotaKey(tenantId: number, date: Date): string {
  const month = date.toISOString().slice(0, 7); // "YYYY-MM" (UTC)
  return `quota:${tenantId}:${month}`;
}

// e.g. "rate-limit:1"
export function rateLimitKey(tenantId: number): string {
  return `rate-limit:${tenantId}`;
}

// e.g. "document-status:<uuid>" (written by the Python worker too)
export function documentStatusKey(documentId: string): string {
  return `document-status:${documentId}`;
}
