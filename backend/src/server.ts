import { buildApp } from "./app.js";
import { env } from "./config/env.js";
import { pool } from "./config/db.js";
const app = await buildApp();
app.addHook("onClose", async () => {
  await pool.end();
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    void app.close();
  });
await app.listen({ host: env.HOST, port: env.PORT });
