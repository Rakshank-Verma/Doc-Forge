// Shared types.

export interface Tenant {
  id: number;
  name: string;
  monthlyDocumentLimit: number;
  requestsPerSecond: number;
}

export type DocumentStatus = "queued" | "processing" | "done" | "failed";

// Lets us write `request.tenant` after the API key check has run.
declare global {
  namespace Express {
    interface Request {
      tenant: Tenant;
    }
  }
}
