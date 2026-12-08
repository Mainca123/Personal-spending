import type { FastifyInstance } from "fastify";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type Tx } from "../../config/db.js";
import { env } from "../../config/env.js";
import { memo, invalidate } from "../../config/cache.js";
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
  checkLinks,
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
  warnThreshold: number;
  spent: string;
};
async function statuses(
  user: string,
  period: string,
  conn: Tx | typeof db = db,
) {
  const rows = await conn.execute<Row>(sql`
    WITH spending AS (
      SELECT category_id, grouping(category_id) AS overall, sum(amount) AS spent
      FROM transactions WHERE user_id=${user} AND direction='out' AND status='confirmed'
        AND transaction_date >= (${period + "-01"}::timestamp AT TIME ZONE ${env.APP_TIMEZONE})
        AND transaction_date < ((${period + "-01"}::date + interval '1 month') AT TIME ZONE ${env.APP_TIMEZONE})
      GROUP BY GROUPING SETS ((category_id), ())
    )
    SELECT b.id,b.month,b.category_id AS "categoryId",c.name AS "categoryName",c.icon AS "categoryIcon",
      c.color AS "categoryColor",b.amount_limit AS "amountLimit",b.warn_threshold AS "warnThreshold",coalesce(s.spent,0) AS spent
    FROM budgets b LEFT JOIN categories c ON c.id=b.category_id AND c.user_id=b.user_id
    LEFT JOIN spending s ON (s.overall=1 AND b.category_id IS NULL) OR (s.overall=0 AND b.category_id=s.category_id)
    WHERE b.user_id=${user} AND b.month=${period} ORDER BY c.sort_order,c.name`);
  return rows.rows.map(
    ({
      spent,
      amountLimit,
      categoryName,
      categoryColor,
      categoryIcon,
      ...row
    }) => ({
      ...row,
      ...(categoryName ? { categoryName, categoryColor, categoryIcon } : {}),
      amountLimit: Number(amountLimit),
      ...budgetUsage(Number(amountLimit), Number(spent), row.warnThreshold),
    }),
  );
}
export const budgetSummary = memo(async (user, period) => {
  const all = await statuses(user, period);
  return {
    month: period,
    overall: all.find((v) => v.categoryId === null) ?? null,
    byCategory: all.filter((v) => v.categoryId !== null),
  };
});
const fields = {
  amountLimit: money,
  warnThreshold: z.number().int().min(1).max(100),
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
    const row = await db.transaction(async (tx) => {
      await checkLinks(tx, user, values);
      const [budget] = await tx
        .insert(b)
        .values({ ...values, userId: user })
        .returning();
      return required(
        (await statuses(user, budget.month, tx)).find(
          (v) => v.id === budget.id,
        ),
      );
    });
    invalidate(user);
    return ok(row);
  });
  app.patch("/budgets/:id", async (req) => {
    const user = uid(req),
      id = idOf(req),
      values = patch(fields).parse(req.body);
    const row = await db.transaction(async (tx) => {
      const budget = required(
        (
          await tx
            .update(b)
            .set({ ...values, updatedAt: new Date() })
            .where(and(eq(b.userId, user), eq(b.id, id)))
            .returning()
        )[0],
      );
      return required(
        (await statuses(user, budget.month, tx)).find((v) => v.id === id),
      );
    });
    invalidate(user);
    return ok(row);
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
