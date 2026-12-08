import { readdir, readFile } from "node:fs/promises";
import { pool } from "../config/db.js";
const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(184361110)");
  await client.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)",
  );
  const directory = "src/db/migrations";
  const files = (await readdir(directory))
    .filter((file) => /^\d+_.+\.sql$/.test(file))
    .sort();
  const applied = new Set(
    (
      await client.query<{ name: string }>("SELECT name FROM schema_migrations")
    ).rows.map((row) => row.name),
  );
  for (const file of files) {
    const name = file.slice(0, -4);
    if (applied.has(name)) continue;
    await client.query(await readFile(directory + "/" + file, "utf8"));
    await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [
      name,
    ]);
  }
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
