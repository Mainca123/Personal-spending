import type { FastifyInstance } from "fastify";
import { and, eq, or, sql, count } from "drizzle-orm";
import { z } from "zod";
import { db, type Tx } from "../../config/db.js";
import { goals as g } from "../../db/schema.js";
import { firstOpenMonth, requireOpenPeriod } from "../../utils/periods.js";
import { loadGoals, longTermGoals, withReviews } from "../advice/goals.js";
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
// Plans may be created ahead of time. Only today's daily goals can change.
function requireWritableGoal(period?: string | null, creating = false) {
  if (period?.length !== 10) return requireOpenPeriod(period);
  const day = today();
  if (period < day || (!creating && period !== day))
    throw new ApiError(
      403,
      "PERIOD_LOCKED",
      "Chỉ có thể chỉnh sửa và chấm mục tiêu trong ngày thực hiện.",
    );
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
    const ancestor = required(
      (
        await tx
          .select({
            parent: g.parentId,
            period: g.periodKey,
            percent: g.completionPercent,
            reason: g.incompleteReason,
          })
          .from(g)
          .where(and(eq(g.userId, user), eq(g.id, next)))
      )[0],
    );
    requireWritableGoal(ancestor.period);
    if (
      next === parentId &&
      (ancestor.percent === 100 ||
        (ancestor.percent === 0 && ancestor.reason !== null))
    )
      throw new ApiError(
        400,
        "INVALID_PARENT",
        "Mục tiêu cha đã hoàn thành hoặc không đạt. Hãy chọn mục tiêu khác.",
      );
    next = ancestor.parent;
  }
}
// The day/month list needs parent captions and at most two active plans
// to decide whether the shortcut opens one plan or the plans tab.
async function focusedGoals(user: string, focus: string) {
  const period = focus.length <= 10;
  const kind = focus.length === 7 ? "monthly" : "daily";
  const match = period
    ? sql`${g.id} IN (
    WITH visible AS (
      SELECT id, parent_id FROM goals
      WHERE user_id=${user} AND scope=${kind} AND period_key=${focus}
    )
    SELECT id FROM visible
    UNION ALL SELECT parent_id FROM visible WHERE parent_id IS NOT NULL
    UNION ALL (SELECT id FROM goals WHERE user_id=${user}
      AND scope='long_term' AND NOT is_completed LIMIT 2)
  )`
    : or(
        eq(g.id, focus),
        eq(g.parentId, focus),
        sql`${g.id} = (SELECT parent_id FROM goals WHERE user_id=${user} AND id=${focus})`,
      );
  const rows = await db
    .select()
    .from(g)
    .where(and(eq(g.userId, user), match))
    .orderBy(g.sortOrder, g.priority, g.createdAt, g.id);
  if (!period) {
    const selected = required(rows.find((row) => row.id === focus));
    if (selected.scope === "long_term") {
      const branch = await loadGoals(user, db, focus);
      const root = (await withReviews(user, branch, db, true)).find(
        (row) => row.id === focus,
      );
      return rows.map((row) => (row.id === focus ? required(root) : row));
    }
  }
  return rows;
}
export function goalRoutes(app: FastifyInstance) {
  app.get("/goals", async (req) => {
    const q = z
      .union([
        z.strictObject({
          focus: z.union([day, month, z.uuid().toLowerCase()]),
        }),
        z.strictObject({
          scope: scope.optional(),
          periodKey: fields.periodKey.optional(),
        }),
      ])
      .parse(req.query);
    if ("focus" in q) return ok(await focusedGoals(uid(req), q.focus));
    if (q.scope === "long_term")
      return ok(q.periodKey ? [] : await longTermGoals(uid(req)));
    if (!q.scope) {
      const all = await withReviews(uid(req), await loadGoals(uid(req)));
      return ok(
        all.filter((row) => !q.periodKey || row.periodKey === q.periodKey),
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
        rated: sql<number>`count(*) filter(where ${g.isCompleted} OR ${g.incompleteReason} IS NOT NULL)::integer`,
        percent: sql<number>`round(avg(${g.completionPercent}))::integer`,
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
      return {
        total: r?.total ?? 0,
        completed: r?.completed ?? 0,
        ...(key === "daily" && {
          rated: r?.rated ?? 0,
          missed: r && q.date < today() ? r.total - r.rated : 0,
        }),
        percent: r?.percent ?? 0,
      };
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
      requireWritableGoal(q.periodKey, true);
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
      requireWritableGoal(current.periodKey);
      requireWritableGoal(q.periodKey);
      checkPeriod(
        current.scope,
        q.periodKey === undefined ? current.periodKey : q.periodKey,
      );
      if (q.parentId !== undefined && q.parentId !== current.parentId)
        await parent(tx, uid(req), q.parentId, id);
      if (
        Object.entries(q).every(
          ([key, value]) => current[key as keyof typeof current] === value,
        )
      )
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
    const input = z
      .strictObject({
        isCompleted: z.boolean().optional(),
        completionPercent: z.number().int().min(0).max(100).optional(),
        incompleteReason: z.string().trim().max(500).nullish(),
      })
      .refine(
        (v) => v.completionPercent !== undefined || v.isCompleted !== undefined,
      )
      .refine(
        (v) =>
          v.completionPercent === undefined ||
          v.isCompleted === undefined ||
          v.isCompleted === (v.completionPercent === 100),
      )
      .parse(req.body);
    const completionPercent =
      input.completionPercent ?? (input.isCompleted ? 100 : 0);
    const isCompleted = completionPercent === 100;
    const incompleteReason = isCompleted
      ? null
      : input.incompleteReason || null;
    if (!isCompleted && !incompleteReason)
      throw new ApiError(
        422,
        "REASON_REQUIRED",
        "Hãy ghi lý do chưa đạt 100%.",
      );
    return db.transaction(async (tx) => {
      const user = uid(req),
        id = idOf(req);
      await lockUser(tx, user);
      const where = and(eq(g.userId, user), eq(g.id, id));
      const current = required((await tx.select().from(g).where(where))[0]);
      requireWritableGoal(current.periodKey);
      if (
        completionPercent === current.completionPercent &&
        incompleteReason === current.incompleteReason
      )
        return ok(current);
      if (isCompleted && current.scope === "long_term") {
        const all = await withReviews(user, await loadGoals(user, tx, id), tx);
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
                completionPercent,
                incompleteReason,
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
      const id = idOf(req);
      const current = required(
        (
          await tx
            .select({ period: g.periodKey })
            .from(g)
            .where(and(eq(g.userId, uid(req)), eq(g.id, id)))
        )[0],
      );
      requireWritableGoal(current.period);
      const [lockedChild] = await tx
        .select({ id: g.id })
        .from(g)
        .where(
          and(
            eq(g.userId, uid(req)),
            eq(g.parentId, id),
            sql`(${g.periodKey} < ${firstOpenMonth()} OR
              (${g.scope}='daily' AND ${g.periodKey} <> ${today()}))`,
          ),
        )
        .limit(1);
      if (lockedChild)
        throw new ApiError(
          403,
          "PERIOD_LOCKED",
          "Không thể xóa vì có mục tiêu con thuộc kỳ đã khóa.",
        );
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
