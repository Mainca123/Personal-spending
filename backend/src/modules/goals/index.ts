import type { FastifyInstance } from "fastify";
import { and, eq, sql, count } from "drizzle-orm";
import { z } from "zod";
import { db, type Tx } from "../../config/db.js";
import { goals as g } from "../../db/schema.js";
import { loadGoals, withReviews } from "../advice/goals.js";
import {
  ok,
  deleted,
  uid,
  idOf,
  required,
  month,
  day,
  today,
  patch,
  label,
  lockUser,
  ApiError,
} from "../../utils/api.js";
const scope = z.enum(["long_term", "monthly", "daily"]);
const fields = {
  parentId: z.uuid().nullable(),
  periodKey: z.union([month, day]).nullable(),
  title: label(200),
  note: z.string().max(500).nullable(),
  priority: z.number().int().min(1).max(3),
};
function checkPeriod(kind: string, period: string | null | undefined) {
  if (
    kind === "long_term"
      ? period != null
      : !(kind === "monthly" ? month : day).safeParse(period).success
  )
    throw new ApiError(400, "INVALID_PERIOD", "Kỳ mục tiêu không hợp lệ.");
}
async function parent(
  tx: Tx,
  user: string,
  parentId?: string | null,
  id?: string,
) {
  let next = parentId;
  const seen = new Set([id]);
  while (next) {
    if (seen.has(next))
      throw new ApiError(
        400,
        "INVALID_PARENT",
        "Mục tiêu cha tạo thành vòng lặp.",
      );
    seen.add(next);
    next = required(
      (
        await tx
          .select({ parent: g.parentId })
          .from(g)
          .where(and(eq(g.userId, user), eq(g.id, next)))
      )[0],
    ).parent;
  }
}
export function goalRoutes(app: FastifyInstance) {
  app.get("/goals", async (req) => {
    const q = z
      .strictObject({
        scope: scope.optional(),
        periodKey: fields.periodKey.optional(),
      })
      .parse(req.query);
    if (!q.scope || q.scope === "long_term") {
      const all = await withReviews(uid(req), await loadGoals(uid(req)));
      return ok(
        all.filter(
          (row) =>
            (!q.scope || row.scope === q.scope) &&
            (!q.periodKey || row.periodKey === q.periodKey),
        ),
      );
    }
    return ok(
      await db
        .select()
        .from(g)
        .where(
          and(
            eq(g.userId, uid(req)),
            q.scope && eq(g.scope, q.scope),
            q.periodKey ? eq(g.periodKey, q.periodKey) : undefined,
          ),
        )
        .orderBy(g.sortOrder, g.priority, g.createdAt),
    );
  });
  app.get("/goals/summary", async (req) => {
    const q = z
      .strictObject({ date: day.default(today), month: month.optional() })
      .parse(req.query);
    const rows = await db
      .select({
        scope: g.scope,
        total: count(),
        completed: sql<number>`count(*) filter(where ${g.isCompleted})::integer`,
      })
      .from(g)
      .where(
        and(
          eq(g.userId, uid(req)),
          sql`(${g.scope}='long_term' OR (${g.scope}='daily' AND ${g.periodKey}=${q.date}) OR (${g.scope}='monthly' AND ${g.periodKey}=${q.month ?? q.date.slice(0, 7)}))`,
        ),
      )
      .groupBy(g.scope);
    const summary = (key: string) => {
      const r = rows.find((v) => v.scope === key);
      return { total: r?.total ?? 0, completed: r?.completed ?? 0 };
    };
    return ok({
      longTerm: summary("long_term"),
      monthly: summary("monthly"),
      daily: summary("daily"),
    });
  });
  app.post("/goals", async (req) => {
    const q = z
      .strictObject(fields)
      .partial()
      .extend({ scope, title: fields.title })
      .parse(req.body);
    checkPeriod(q.scope, q.periodKey);
    return db.transaction(async (tx) => {
      await lockUser(tx, uid(req));
      await parent(tx, uid(req), q.parentId);
      return ok(
        (
          await tx
            .insert(g)
            .values({ ...q, userId: uid(req) })
            .returning()
        )[0],
      );
    });
  });
  app.patch("/goals/:id", async (req) => {
    const q = patch(fields).parse(req.body),
      id = idOf(req),
      where = and(eq(g.userId, uid(req)), eq(g.id, id));
    return db.transaction(async (tx) => {
      await lockUser(tx, uid(req));
      const current = required(
        (await tx.select().from(g).where(where).for("update"))[0],
      );
      checkPeriod(
        current.scope,
        q.periodKey === undefined ? current.periodKey : q.periodKey,
      );
      await parent(tx, uid(req), q.parentId, id);
      if (Object.entries(q).every(([key, value]) => current[key as keyof typeof current] === value))
        return ok(current);
      return ok(
        (
          await tx
            .update(g)
            .set({ ...q, updatedAt: new Date() })
            .where(where)
            .returning()
        )[0],
      );
    });
  });
  app.patch("/goals/:id/toggle", async (req) => {
    const { isCompleted } = z
      .strictObject({ isCompleted: z.boolean() })
      .parse(req.body);
    return db.transaction(async (tx) => {
      const user = uid(req),
        id = idOf(req);
      await lockUser(tx, user);
      const where = and(eq(g.userId, user), eq(g.id, id));
      const current = required((await tx.select().from(g).where(where))[0]);
      if (isCompleted === current.isCompleted) return ok(current);
      if (
        isCompleted &&
        current.scope === "long_term"
      ) {
        const all = await withReviews(user, await loadGoals(user, tx), tx);
        if (!all.find((row) => row.id === id)?.review?.ready)
          throw new ApiError(
            409,
            "REVIEW_REQUIRED",
            "Cần đánh giá AI mới và đủ căn cứ để hoàn thành.",
          );
      }
      return ok(
        required(
          (
            await tx
              .update(g)
              .set({
                isCompleted,
                completedAt: isCompleted
                  ? sql`coalesce(${g.completedAt},now())`
                  : null,
                updatedAt: new Date(),
              })
              .where(where)
              .returning()
          )[0],
        ),
      );
    });
  });
  app.delete("/goals/:id", async (req) => {
    await db.transaction(async (tx) => {
      await lockUser(tx, uid(req));
      required(
        (
          await tx
            .delete(g)
            .where(and(eq(g.userId, uid(req)), eq(g.id, idOf(req))))
            .returning({ id: g.id })
        )[0],
      );
    });
    return deleted;
  });
}
