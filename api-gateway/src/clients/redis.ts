// Redis connection, used for rate limiting, quotas, and the job-status cache.
import { Redis } from "ioredis";
import { config } from "../config.js";

// lazyConnect: connect on the first command instead of at import time.
export const redis = new Redis(config.redisUrl, { lazyConnect: true });
