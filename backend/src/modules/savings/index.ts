import type { FastifyInstance } from "fastify";
import { and, desc, eq, lt } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../config/db.js";
import { invalidate, memo } from "../../config/cache.js";
import { savingsEntries, savingsTargets } from "../../db/schema.js";
import { deleted, idOf, money, month, ok, queryMonth, required, uid } from "../../utils/api.js";

const targetBody = z.strictObject({
  month,
  minAmount: money,
  autoRenew: z.boolean().default(true),
});
const entryBody = z.strictObject({
  month,
  amount: money,
  note: z.string().max(300).optional(),
  savedAt: z.iso.datetime({ offset: true }).optional(),
});
const targetMonth = (user: string, period: string) =>
  and(eq(savingsTargets.userId, user), eq(savingsTargets.month, period));

async function monthlyTarget(user: string, period: string) {
  const findTarget = () => db.select().from(savingsTargets).where(targetMonth(user, period));
  const [current] = await findTarget();
  if (current) return current;

  const [previous] = await db
    .select({ minAmount: savingsTargets.minAmount })
    .from(savingsTargets)
    .where(and(
      eq(savingsTargets.userId, user),
      lt(savingsTargets.month, period),
      eq(savingsTargets.autoRenew, true),
    ))
    .orderBy(desc(savingsTargets.month))
    .limit(1);
  if (!previous) return null;

  const [renewed] = await db.insert(savingsTargets)
    .values({ userId: user, month: period, minAmount: previous.minAmount })
    .onConflictDoNothing()
    .returning();
  return renewed ?? (await findTarget())[0] ?? null;
}

const savingsSummary = memo(async (user, period) => {
  const [target, entries] = await Promise.all([
    monthlyTarget(user, period),
    db.select().from(savingsEntries)
      .where(and(eq(savingsEntries.userId, user), eq(savingsEntries.month, period)))
      .orderBy(desc(savingsEntries.savedAt), desc(savingsEntries.createdAt)),
  ]);
  const savedAmount = entries.reduce((sum, entry) => sum + entry.amount, 0);
  return {
    month: period,
    target,
    savedAmount,
    remainingAmount: target ? Math.max(0, target.minAmount - savedAmount) : 0,
    percentAchieved: target ? Math.round((savedAmount * 10000) / target.minAmount) / 100 : 0,
    isAchieved: Boolean(target && savedAmount >= target.minAmount),
    entries,
  };
});

export function savingsRoutes(app: FastifyInstance) {
  app.get("/savings", async (req) => ok(await savingsSummary(uid(req), queryMonth(req))));

  app.put("/savings/target", async (req) => {
    const user = uid(req);
    const { month: period, minAmount, autoRenew } = targetBody.parse(req.body);
    await db.insert(savingsTargets)
      .values({ userId: user, month: period, minAmount, autoRenew })
      .onConflictDoUpdate({
        target: [savingsTargets.userId, savingsTargets.month],
        set: { minAmount, autoRenew, updatedAt: new Date() },
      });
    invalidate(user);
    return ok(await savingsSummary(user, period));
  });

  app.delete("/savings/target", async (req) => {
    const user = uid(req);
    const { month: period } = z.strictObject({ month }).parse(req.query);
    await db.delete(savingsTargets).where(targetMonth(user, period));
    invalidate(user);
    return deleted;
  });

  app.post("/savings/entries", async (req) => {
    const user = uid(req);
    const { savedAt, ...values } = entryBody.parse(req.body);
    const [entry] = await db.insert(savingsEntries)
      .values({ ...values, userId: user, savedAt: savedAt ? new Date(savedAt) : undefined })
      .returning();
    invalidate(user);
    return ok(entry);
  });

  app.delete("/savings/entries/:id", async (req) => {
    const user = uid(req);
    const [entry] = await db.delete(savingsEntries)
      .where(and(eq(savingsEntries.userId, user), eq(savingsEntries.id, idOf(req))))
      .returning({ id: savingsEntries.id });
    required(entry);
    invalidate(user);
    return deleted;
  });
}
