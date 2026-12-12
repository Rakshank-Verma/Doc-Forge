// PostgreSQL connection pool, shared by the whole app.
import pg from "pg";
import { config } from "../config.js";

export const db = new pg.Pool({
  connectionString: config.databaseUrl,
  max: 10,
});
