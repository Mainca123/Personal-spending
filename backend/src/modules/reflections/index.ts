import type { FastifyInstance } from "fastify";
import { and, eq, sql, count } from "drizzle-orm";
import { z } from "zod";
import { db, type Tx } from "../../config/db.js";
import {
  dailyReflections as r,
  userReflectionStats as s,
} from "../../db/schema.js";
import { score, rules } from "../../utils/reflection-engine.js";
import { requireToday } from "../../utils/periods.js";
import {
  ok,
  uid,
  idOf,
  required,
  label,
  today,
  day,
  queryMonth,
  patch,
  ApiError,
} from "../../utils/api.js";

const statsFields = {
  totalPoints: s.totalPoints,
  currentStreak: s.currentStreak,
  longestStreak: s.longestStreak,
  lastQualifiedDate: s.lastQualifiedDate,
};
const editable = {
  content: label(300),
  improvementPlan: z.string().max(300).nullable(),
};
async function lockStats(tx: Tx, user: string) {
  return required(
    (
      await tx
        .select(statsFields)
        .from(s)
        .where(eq(s.userId, user))
        .for("update")
    )[0],
  );
}
async function recalculate(tx: Tx, user: string) {
  const entries = await tx
    .select({
      id: r.id,
      logDate: r.logDate,
      type: r.type,
      pointsAwarded: r.pointsAwarded,
    })
    .from(r)
    .where(eq(r.userId, user))
    .orderBy(r.logDate, r.createdAt, r.id);
  const result = score(entries);
  const changes = [];
  for (const e of entries) {
    const award = result.awards.get(e.id)!;
    const points = award.points + award.streakBonus;
    if (points !== e.pointsAwarded) changes.push({ id: e.id, points });
  }
  if (changes.length)
    await tx.execute(sql`UPDATE daily_reflections r SET points_awarded=c.points
    FROM jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) AS c(id uuid,points smallint) WHERE r.user_id=${user} AND r.id=c.id`);
  await tx
    .update(s)
    .set({ ...result.stats, updatedAt: new Date() })
    .where(eq(s.userId, user));
  return result;
}
export function reflectionRoutes(app: FastifyInstance) {
  app.get("/reflections", async (req) => {
    const { date } = z
      .strictObject({ date: day.default(today) })
      .parse(req.query);
    const [items, [stats]] = await Promise.all([
      db
        .select()
        .from(r)
        .where(and(eq(r.userId, uid(req)), eq(r.logDate, date)))
        .orderBy(r.createdAt, r.id),
      db
        .select(statsFields)
        .from(s)
        .where(eq(s.userId, uid(req))),
    ]);
    const good = items.filter((v) => v.type === "good"),
      bad = items.filter((v) => v.type === "bad");
    return ok({
      date,
      good,
      bad,
      rules,
      isGoodQualified: !!good.length,
      isBadQualified: !!bad.length,
      isDayComplete: !!good.length && !!bad.length,
      stats,
    });
  });
  app.get("/reflections/history", async (req) => {
    const month = queryMonth(req);
    const rows = await db
      .select({
        date: r.logDate,
        goodCount: sql<number>`count(*) filter(where type='good')::int`,
        badCount: sql<number>`count(*) filter(where type='bad')::int`,
      })
      .from(r)
      .where(
        and(
          eq(r.userId, uid(req)),
          sql`${r.logDate} >= ${month + "-01"}::date AND ${r.logDate} < ${month + "-01"}::date + interval '1 month'`,
        ),
      )
      .groupBy(r.logDate)
      .orderBy(r.logDate);
    return ok(
      rows.map((v) => ({
        ...v,
        isQualified: v.goodCount > 0,
        isComplete: v.goodCount > 0 && v.badCount > 0,
      })),
    );
  });
  app.post("/reflections", async (req) => {
    const q = z
      .strictObject({
        ...editable,
        improvementPlan: editable.improvementPlan.optional(),
        logDate: day,
        type: z.enum(["good", "bad"]),
      })
      .parse(req.body);
    requireToday(q.logDate);
    const trimmedPlan = q.improvementPlan?.trim() || null;
    if (q.type === "bad" && !trimmedPlan)
      throw new ApiError(
        422,
        "IMPROVEMENT_PLAN_REQUIRED",
        "Vui lòng nhập cách cải thiện cho điều chưa tốt.",
      );
    return db.transaction(async (tx) => {
      const user = uid(req);
      const previous = await lockStats(tx, user);
      const counts = await tx
        .select({ type: r.type, total: count() })
        .from(r)
        .where(and(eq(r.userId, user), eq(r.logDate, q.logDate)))
        .groupBy(r.type);
      const countFor = (type: string) =>
        counts.find((row) => row.type === type)?.total ?? 0;
      const total = countFor(q.type);
      if (total >= (q.type === "good" ? rules.goodMax : rules.badMax))
        throw new ApiError(
          422,
          q.type.toUpperCase() + "_LIMIT_EXCEEDED",
          "Đã đạt giới hạn trong ngày.",
        );
      const [item] = await tx
        .insert(r)
        .values({
          ...q,
          improvementPlan: q.type === "bad" ? trimmedPlan : null,
          userId: user,
          createdAt: sql`clock_timestamp()`,
        })
        .returning();
      const backfill =
        previous.lastQualifiedDate !== null &&
        q.logDate < previous.lastQualifiedDate;
      const { awards, stats } = backfill
        ? await recalculate(tx, user)
        : score([item], {
            stats: previous,
            date: q.logDate,
            good: countFor("good"),
            bad: countFor("bad"),
          });
      const { points, streakBonus } = awards.get(item.id)!;
      if (!backfill) {
        await tx
          .update(s)
          .set({ ...stats, updatedAt: new Date() })
          .where(eq(s.userId, user));
        if (points + streakBonus)
          await tx
            .update(r)
            .set({ pointsAwarded: points + streakBonus })
            .where(and(eq(r.userId, user), eq(r.id, item.id)));
      }
      return ok({
        item: { ...item, pointsAwarded: points + streakBonus },
        pointsEarned: points,
        streakBonus,
        stats,
      });
    });
  });
  app.patch("/reflections/:id", async (req) => {
    const body = patch(editable).parse(req.body);
    const existing = required(
      (
        await db
          .select({ id: r.id, type: r.type, logDate: r.logDate })
          .from(r)
          .where(and(eq(r.userId, uid(req)), eq(r.id, idOf(req))))
      )[0],
    );
    requireToday(existing.logDate);
    if (existing.type === "bad" && "improvementPlan" in body) {
      const cleaned = body.improvementPlan?.trim() || null;
      if (!cleaned)
        throw new ApiError(
          422,
          "IMPROVEMENT_PLAN_REQUIRED",
          "Vui lòng nhập cách cải thiện cho điều chưa tốt.",
        );
      body.improvementPlan = cleaned;
    }
    return ok(
      required(
        (
          await db
            .update(r)
            .set({ ...body, updatedAt: new Date() })
            .where(and(eq(r.userId, uid(req)), eq(r.id, idOf(req))))
            .returning()
        )[0],
      ),
    );
  });
  app.delete("/reflections/:id", async (req) =>
    db.transaction(async (tx) => {
      await lockStats(tx, uid(req));
      const [entry] = await tx.select({logDate:r.logDate}).from(r)
        .where(and(eq(r.userId, uid(req)), eq(r.id, idOf(req))));
      requireToday(required(entry).logDate);
      required(
        (
          await tx
            .delete(r)
            .where(and(eq(r.userId, uid(req)), eq(r.id, idOf(req))))
            .returning({ id: r.id })
        )[0],
      );
      return ok({
        deleted: true,
        stats: (await recalculate(tx, uid(req))).stats,
      });
    }),
  );
}
