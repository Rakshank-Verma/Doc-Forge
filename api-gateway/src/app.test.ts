// Tests requests that are rejected before any database or Redis call,
// so they run without Docker.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

// Fake settings: nothing below connects to these.
process.env.DATABASE_URL ??= "postgres://test:test@localhost:1/test";
process.env.REDIS_URL ??= "redis://localhost:1";
process.env.QUEUE_URL ??= "http://localhost:1/queue";
process.env.BUCKET_NAME ??= "test-bucket";

let server: Server;
let baseUrl: string;

before(async () => {
  const { app } = await import("./app.js"); // imported after the env vars are set
  server = app.listen(0); // 0 = any free port
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.close();
  const { redis } = await import("./clients/redis.js");
  redis.disconnect();
});

test("/v1 routes need an API key", async () => {
  const response = await fetch(`${baseUrl}/v1/usage`);
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Missing x-api-key header" });
});

test("broken JSON gets a 400, not a crash", async () => {
  const response = await fetch(`${baseUrl}/v1/documents`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{ not json",
  });
  assert.equal(response.status, 400);
});

test("unknown routes get a JSON 404", async () => {
  const response = await fetch(`${baseUrl}/nope`);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Not found" });
});
