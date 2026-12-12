// Unit tests for the small helper functions. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { hashApiKey } from "./api-key.js";
import { monthlyQuotaKey, rateLimitKey, documentStatusKey } from "./redis-keys.js";

test("hashApiKey returns the SHA-256 hex digest", () => {
  // Same value that is stored for the demo key in database/02-demo-data.sql
  assert.equal(
    hashApiKey("df_demo_key_change_me"),
    "69efb92efc5549203f42b067273a982ae1cd10bc51276004388ada4125b3cca4",
  );
});

test("monthlyQuotaKey uses tenant id and YYYY-MM", () => {
  assert.equal(monthlyQuotaKey(7, new Date("2026-12-11T10:00:00Z")), "quota:7:2026-12");
});

test("other Redis keys are stable", () => {
  assert.equal(rateLimitKey(3), "rate-limit:3");
  assert.equal(documentStatusKey("abc"), "document-status:abc");
});
