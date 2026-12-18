import type { FastifyInstance } from "fastify";
import { sql } from "drizzle-orm";
import { db } from "../../config/db.js";
import { env } from "../../config/env.js";
import { memo } from "../../config/cache.js";
import { budgetSummary, loadBudgetSummary } from "../budgets/index.js";
import { ok, uid, queryMonth } from "../../utils/api.js";
export async function loadOverview(user: string, period: string, readBudgets = loadBudgetSummary) {
  const start = period + "-01",
    tz = env.APP_TIMEZONE;
  const [budgets, totals, categories, days] = await Promise.all([
    readBudgets(user, period),
    db.execute<{ spent: string; income: string; previous: string }>(sql`
      SELECT sum(amount) FILTER (WHERE transaction_date>=start_at AND direction='out') spent,
        sum(amount) FILTER (WHERE transaction_date>=start_at AND direction='in') income,
        sum(amount) FILTER (WHERE transaction_date<start_at AND direction='out') previous
      FROM transactions CROSS JOIN (SELECT ${start}::timestamp AT TIME ZONE ${tz} start_at) bounds
      WHERE user_id=${user} AND status='confirmed'
      AND transaction_date >= ((${start}::date-interval '1 month') AT TIME ZONE ${tz})
      AND transaction_date < ((${start}::date+interval '1 month') AT TIME ZONE ${tz})`),
    db.execute<{
      categoryId: string | null;
      categoryName: string;
      color: string;
      icon: string;
      total: string;
    }>(sql`
      SELECT t.category_id "categoryId",coalesce(c.name,'Khác') "categoryName",coalesce(c.color,'#64748B') color,coalesce(c.icon,'tag') icon,sum(t.amount) total
      FROM transactions t LEFT JOIN categories c ON c.id=t.category_id AND c.user_id=t.user_id
      WHERE t.user_id=${user} AND status='confirmed' AND direction='out'
      AND transaction_date >= (${start}::timestamp AT TIME ZONE ${tz})
      AND transaction_date < ((${start}::date+interval '1 month') AT TIME ZONE ${tz})
      GROUP BY t.category_id,c.id,c.name,c.color,c.icon ORDER BY total DESC,t.category_id`),
    db.execute<{ date: string; total: string }>(sql`
      WITH daily AS (SELECT (transaction_date AT TIME ZONE ${tz})::date AS spending_date,sum(amount) total
        FROM transactions WHERE user_id=${user} AND status='confirmed' AND direction='out'
        AND transaction_date >= (${start}::timestamp AT TIME ZONE ${tz})
        AND transaction_date < ((${start}::date+interval '1 month') AT TIME ZONE ${tz}) GROUP BY spending_date)
      SELECT to_char(d,'YYYY-MM-DD') AS date,coalesce(daily.total,0) total FROM generate_series(${start}::timestamp,
        ${start}::timestamp+interval '1 month'-interval '1 day',interval '1 day') d LEFT JOIN daily ON daily.spending_date=d ORDER BY d`),
  ]);
  const totalSpent = Number(totals.rows[0].spent),
    previousMonthSpent = Number(totals.rows[0].previous);
  const alertCount = { warning: 0, exceeded: 0 };
  for (const b of [budgets.overall, ...budgets.byCategory])
    if (b?.alertLevel === "warning" || b?.alertLevel === "exceeded")
      alertCount[b.alertLevel]++;
  return {
    month: period,
    totalSpent,
    totalIncome: Number(totals.rows[0].income),
    previousMonthSpent,
    spentChangePercent: previousMonthSpent
      ? Math.round(
          ((totalSpent - previousMonthSpent) * 10000) / previousMonthSpent,
        ) / 100
      : null,
    overallBudget: budgets.overall,
    categoryBudgets: budgets.byCategory,
    alertCount,
    byCategory: categories.rows.map((r) => ({
      ...r,
      total: Number(r.total),
      percent: totalSpent
        ? Math.round((Number(r.total) * 10000) / totalSpent) / 100
        : 0,
    })),
    dailyTrend: days.rows.map((r) => ({ ...r, total: Number(r.total) })),
  };
}
export const overview = memo((user, period) => loadOverview(user, period, budgetSummary));
export function statsRoutes(app: FastifyInstance) {
  app.get("/stats/overview", async (req) =>
    ok(await overview(uid(req), queryMonth(req))),
  );
}
