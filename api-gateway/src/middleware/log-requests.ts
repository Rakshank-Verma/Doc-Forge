// Logs one line per request when it finishes, e.g. "POST /v1/documents 202 34ms".
import type { NextFunction, Request, Response } from "express";

export function logRequests(request: Request, response: Response, next: NextFunction) {
  const started = Date.now();
  response.on("finish", () => {
    console.log(`${request.method} ${request.originalUrl} ${response.statusCode} ${Date.now() - started}ms`);
  });
  next();
}
