import type { FastifyInstance } from "fastify";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../config/db.js";
import { env } from "../../config/env.js";
import { initializedBudgetMonths, memo, invalidate } from "../../config/cache.js";
import { budgets as b } from "../../db/schema.js";
import {
  ok,
  deleted,
  patch,
  month,
  money,
  uid,
  idOf,
  required,
  queryMonth,
} from "../../utils/api.js";
import { budgetUsage } from "../../utils/budget-alert.js";
type Row = {
  id: string;
  month: string;
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  categoryIcon: string | null;
  amountLimit: string;
  budgetType: typeof b.$inferSelect.budgetType;
  warnThreshold: number;
  autoRenew: boolean;
  spent: string;
};
const budgetColumns = sql`
  b.id,b.month,b.category_id AS "categoryId",c.name AS "categoryName",c.icon AS "categoryIcon",
  c.color AS "categoryColor",b.amount_limit AS "amountLimit",b.warn_threshold AS "warnThreshold",
  b.auto_renew AS "autoRenew",b.budget_type AS "budgetType"`;

function budgetStatus({ spent, amountLimit, categoryName, categoryColor, categoryIcon, ...row }: Row) {
  return {
    ...row,
    ...(categoryName ? { categoryName, categoryColor, categoryIcon } : {}),
    amountLimit: Number(amountLimit),
    ...budgetUsage(Number(amountLimit), Number(spent), row.warnThreshold, row.budgetType),
  };
}

function spendingWindow(start: SQL) {
  return sql`transaction_date >= (${start}::timestamp AT TIME ZONE ${env.APP_TIMEZONE})
    AND transaction_date < ((${start}::date + interval '1 month') AT TIME ZONE ${env.APP_TIMEZONE})`;
}

async function statuses(user: string, period: string) {
  const rows = await db.execute<Row>(sql`
    WITH spending AS (
      SELECT category_id, grouping(category_id) AS overall, sum(amount) AS spent
      FROM transactions WHERE user_id=${user} AND direction='out' AND status='confirmed'
        AND ${spendingWindow(sql`${period + "-01"}`)}
      GROUP BY GROUPING SETS ((category_id), ())
    )
    SELECT ${budgetColumns},coalesce(s.spent,0) AS spent
    FROM budgets b LEFT JOIN categories c ON c.id=b.category_id AND c.user_id=b.user_id
    LEFT JOIN spending s ON (s.overall=1 AND b.category_id IS NULL) OR (s.overall=0 AND b.category_id=s.category_id)
    WHERE b.user_id=${user} AND b.month=${period} ORDER BY c.sort_order,c.name`);
  return rows.rows.map(budgetStatus);
}

async function writeBudget(user: string, mutation: SQL) {
  const { rows } = await db.execute<Row>(sql`
    WITH changed AS (${mutation})
    SELECT ${budgetColumns}, (
      SELECT coalesce(sum(amount),0) FROM transactions t
      WHERE t.user_id=b.user_id AND t.direction='out' AND t.status='confirmed'
        AND (b.category_id IS NULL OR t.category_id=b.category_id)
        AND ${spendingWindow(sql`(b.month || '-01')`)}
    ) AS spent
    FROM changed b LEFT JOIN categories c ON c.id=b.category_id AND c.user_id=b.user_id`);
  const row = required(rows[0]);
  invalidate(user);
  return budgetStatus(row);
}
async function ensureAutoRenewedBudgets(userId: string, month: string) {
  const key = userId + ":" + month;
  if (initializedBudgetMonths.get(key)) return;

  // Manual inserts and renewals claim the same unique month. Only the winner
  // can copy budgets from the most recent INITIALIZED month (even if that
  // month's budgets were later turned off or deleted).
  const { rows } = await db.execute<{ initialized: boolean }>(sql`
    WITH initialized AS (
      SELECT 1 FROM budget_months WHERE user_id=${userId} AND month=${month}
    ), previous_month AS (
      SELECT month FROM budget_months
      WHERE NOT EXISTS (SELECT FROM initialized)
        AND user_id = ${userId} AND month < ${month}
      ORDER BY month DESC LIMIT 1
    ), claimed AS (
      INSERT INTO budget_months (user_id, month)
      SELECT ${userId}, ${month} FROM previous_month
      ON CONFLICT DO NOTHING RETURNING user_id, month
    ), renewed AS (
      INSERT INTO budgets (user_id, month, category_id, amount_limit, warn_threshold, auto_renew, budget_type)
      SELECT c.user_id, c.month, b.category_id, b.amount_limit, b.warn_threshold, TRUE, b.budget_type
      FROM claimed c JOIN budgets b ON b.user_id = c.user_id
      JOIN previous_month p ON p.month = b.month
      WHERE b.auto_renew
      ON CONFLICT DO NOTHING
    )
    SELECT EXISTS (SELECT FROM initialized) OR EXISTS (SELECT FROM claimed) AS initialized`);
  if (rows[0].initialized) initializedBudgetMonths.set(key, true);
}

export async function loadBudgetSummary(user: string, period: string) {
  await ensureAutoRenewedBudgets(user, period);
  const all = await statuses(user, period);
  return {
    month: period,
    overall: all.find((v) => v.categoryId === null) ?? null,
    byCategory: all.filter((v) => v.categoryId !== null),
  };
}
export const budgetSummary = memo(loadBudgetSummary);
const fields = {
  amountLimit: money,
  budgetType: z.enum(["max", "min"]).optional(),
  warnThreshold: z.number().int().min(1).max(100),
  autoRenew: z.boolean().optional(),
};
export function budgetRoutes(app: FastifyInstance) {
  app.get("/budgets", async (req) =>
    ok(await budgetSummary(uid(req), queryMonth(req))),
  );
  app.post("/budgets", async (req) => {
    const user = uid(req),
      values = z
        .strictObject({
          ...fields,
          warnThreshold: fields.warnThreshold.optional(),
          month,
          categoryId: z.uuid().nullable(),
        })
        .parse(req.body);
    const categoryCheck = values.categoryId
      ? sql`FROM categories WHERE id=${values.categoryId} AND user_id=${user} FOR KEY SHARE`
      : sql.empty();
    return ok(await writeBudget(user, sql`
      INSERT INTO budgets (user_id, month, category_id, amount_limit, warn_threshold, auto_renew, budget_type)
      SELECT ${user}, ${values.month}, ${values.categoryId}, ${values.amountLimit},
        ${values.warnThreshold ?? 80}, ${values.autoRenew ?? true}, ${values.budgetType ?? "max"}
      ${categoryCheck}
      RETURNING *`));
  });
  app.patch("/budgets/:id", async (req) => {
    const user = uid(req),
      id = idOf(req),
      values = patch(fields).parse(req.body);
    const update = db.update(b)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(b.userId, user), eq(b.id, id)))
      .returning();
    return ok(await writeBudget(user, update.getSQL()));
  });
  app.delete("/budgets/:id", async (req) => {
    required(
      (
        await db
          .delete(b)
          .where(and(eq(b.userId, uid(req)), eq(b.id, idOf(req))))
          .returning({ id: b.id })
      )[0],
    );
    invalidate(uid(req));
    return deleted;
  });
}
