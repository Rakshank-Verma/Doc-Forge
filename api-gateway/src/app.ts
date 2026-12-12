// Builds the Express app: middleware, routes and error handling.
// Kept separate from server.ts so tests can use the app without starting a real server.
import express, { type NextFunction, type Request, type Response } from "express";
import "./types.js";
import { checkApiKey } from "./middleware/check-api-key.js";
import { logRequests } from "./middleware/log-requests.js";
import { rateLimit } from "./middleware/rate-limit.js";
import { documentRoutes } from "./routes/documents.js";
import { healthRoutes } from "./routes/health.js";
import { usageRoutes } from "./routes/usage.js";

export const app = express();

app.disable("x-powered-by"); // don't advertise that we run Express
app.use(logRequests);
app.use(express.json({ limit: "2mb" })); // parses JSON bodies (room for a base64 logo)

// Public route, no API key needed.
app.use(healthRoutes);

// Everything under /v1 needs an API key and is rate limited.
const v1 = express.Router();
v1.use(checkApiKey);
v1.use(rateLimit);
v1.use(documentRoutes);
v1.use(usageRoutes);
app.use("/v1", v1);

// No route matched.
app.use((_request: Request, response: Response) => {
  response.status(404).json({ error: "Not found" });
});

// Any error thrown in a route ends up here. Express 5 also catches errors from async routes.
app.use((error: any, _request: Request, response: Response, _next: NextFunction) => {
  // Client mistakes, e.g. broken JSON (400) or a body that is too large (413).
  if (error.status >= 400 && error.status < 500) {
    return response.status(error.status).json({ error: error.message });
  }
  console.error(error);
  response.status(500).json({ error: "Internal server error" });
});
