import { createHash } from "node:crypto";

// We never store raw API keys, only their SHA-256 hash.
export function hashApiKey(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex");
}
