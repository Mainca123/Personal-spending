import { buildApp } from "./app.js";
import { env } from "./config/env.js";
import { pool } from "./config/db.js";
import { startReminders } from "./modules/reminders/scheduler.js";
const app = await buildApp();
const stopReminders = startReminders();
app.addHook("onClose", async () => {
  await stopReminders();
  await pool.end();
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    void app.close();
  });
await app.listen({ host: env.HOST, port: env.PORT });
