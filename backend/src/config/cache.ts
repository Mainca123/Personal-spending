import { LRUCache } from "lru-cache";
import { env } from "./env.js";

export function memo<T>(load: (userId: string, month: string) => Promise<T>) {
  const values = new LRUCache<string, Promise<T>>({
    max: env.CACHE_MAX_ITEMS,
    ttl: env.CACHE_DASHBOARD_TTL_MS,
  });
  const invalidate = (user: string) => {
    for (const key of [...values.keys()])
      if (key.startsWith(user + ":")) values.delete(key);
  };
  invalidators.push(invalidate);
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
const invalidators: Array<(user: string) => void> = [];
export const invalidate = (user: string) =>
  invalidators.forEach((fn) => fn(user));
