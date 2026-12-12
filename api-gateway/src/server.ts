// Entry point: starts the Express app and listens for requests.
import { app } from "./app.js";
import { config } from "./config.js";
import { db } from "./clients/database.js";
import { redis } from "./clients/redis.js";

const server = app.listen(config.port, "0.0.0.0", () => {
  console.log(`API gateway listening on port ${config.port}`);
});

// Close connections cleanly when Docker/ECS stops the container.
function shutdown() {
  console.log("Shutting down...");
  server.close(async () => {
    await db.end();
    await redis.quit();
    process.exit(0);
  });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
