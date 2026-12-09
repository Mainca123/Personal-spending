import { LRUCache } from "lru-cache";
import { eq } from "drizzle-orm";
import { db } from "./db.js";
import { env } from "./env.js";
import { publicUser, users } from "../db/schema.js";

type UserStatus = Pick<typeof users.$inferSelect, keyof typeof publicUser | "isLocked" | "tokenVersion">;
export const userStatusCache = new LRUCache<string, UserStatus>({
  max: 1000,
  ttl: 15_000,
  // An in-flight request can finish its read. Deleting its cache entry
  // prevents that read from repopulating the cache after a lock change.
  ignoreFetchAbort: true,
  fetchMethod: async (userId) => {
    const [record] = await db.select({ ...publicUser, isLocked: users.isLocked, tokenVersion: users.tokenVersion })
      .from(users).where(eq(users.id, userId));
    return record;
  },
});

export function invalidateUser(userId: string) {
  userStatusCache.delete(userId.toLowerCase());
}

const invalidators: Array<(user: string) => void> = [];

function monthlyCache<T extends {}>(ttl?: number) {
  const values = new LRUCache<string, T>({ max: env.CACHE_MAX_ITEMS, ttl });
  invalidators.push((user) => {
    for (const key of [...values.keys()])
      if (key.startsWith(user + ":")) values.delete(key);
  });
  return values;
}

export const initializedBudgetMonths = monthlyCache<true>();

export function memo<T>(load: (userId: string, month: string) => Promise<T>) {
  const values = monthlyCache<Promise<T>>(env.CACHE_DASHBOARD_TTL_MS);
  return (user: string, month: string) => {
    const key = user + ":" + month;
    const hit = values.get(key);
    if (hit) return hit;
    const pending = load(user, month).catch((error) => {
      if (values.peek(key) === pending) values.delete(key);
      throw error;
    });
    values.set(key, pending);
    return pending;
  };
}
export const invalidate = (user: string) =>
  invalidators.forEach((fn) => fn(user));
