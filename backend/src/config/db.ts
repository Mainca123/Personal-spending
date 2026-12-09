import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { env } from "./env.js";
export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  max: env.DB_POOL_MAX,
  idleTimeoutMillis: env.DB_POOL_IDLE_TIMEOUT_MS,
  connectionTimeoutMillis: 15000,
  ssl: env.DB_SSL ? { rejectUnauthorized: false } : false,
});
export const db = drizzle(pool);
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
