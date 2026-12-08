import { LRUCache } from "lru-cache";
import { eq } from "drizzle-orm";
import { db } from "./db.js";
import { env } from "./env.js";
import { users } from "../db/schema.js";

export function memo<T>(load: (userId: string, month: string) => Promise<T>) {
  const values = new LRUCache<string, { revision: bigint; result: Promise<T> }>(
    {
      max: env.CACHE_MAX_ITEMS,
      ttl: env.CACHE_DASHBOARD_TTL_MS,
    },
  );
  const invalidate = (user: string) => {
    for (const key of [...values.keys()])
      if (key.startsWith(user + ":")) values.delete(key);
  };
  invalidators.push(invalidate);
  return async (user: string, month: string) => {
    const [owner] = await db
      .select({ revision: users.dashboardRevision })
      .from(users)
      .where(eq(users.id, user));
    if (!owner) return load(user, month);
    const key = user + ":" + month;
    const hit = values.get(key);
    if (hit?.revision === owner.revision) return hit.result;
    const pending = load(user, month).catch((error) => {
      if (values.peek(key)?.result === pending) values.delete(key);
      throw error;
    });
    values.set(key, { revision: owner.revision, result: pending });
    return pending;
  };
}
const invalidators: Array<(user: string) => void> = [];
export const invalidate = (user: string) =>
  invalidators.forEach((fn) => fn(user));
