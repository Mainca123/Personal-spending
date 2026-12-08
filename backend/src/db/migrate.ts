import { readFile } from "node:fs/promises";
import { pool } from "../config/db.js";
const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(184361110)");
  await client.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)",
  );
  const name = "0001_initial";
  if (
    !(
      await client.query("SELECT name FROM schema_migrations WHERE name=$1", [
        name,
      ])
    ).rowCount
  ) {
    await client.query(
      await readFile("src/db/migrations/0001_initial.sql", "utf8"),
    );
    await client.query("INSERT INTO schema_migrations VALUES ($1)", [name]);
  }
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
