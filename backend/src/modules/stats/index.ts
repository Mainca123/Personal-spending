import type { FastifyInstance } from "fastify";
import { sql } from "drizzle-orm";
import { db } from "../../config/db.js";
import { env } from "../../config/env.js";
import { memo } from "../../config/cache.js";
import { budgetSummary, loadBudgetSummary } from "../budgets/index.js";
import { ok, uid, queryMonth } from "../../utils/api.js";
export async function loadOverview(
  user: string,
  period: string,
  readBudgets = loadBudgetSummary,
) {
  const start = period + "-01",
    tz = env.APP_TIMEZONE;
  // Aggregate before joining category metadata. Grouping distinguishes an
  // uncategorized expense (NULL category_id) from a daily total.
  const [budgets, totals, aggregates] = await Promise.all([
    readBudgets(user, period),
    db.execute<{ income: string | null; previous: string | null }>(sql`
      SELECT sum(amount) FILTER (WHERE direction='in') AS income,
        sum(amount) FILTER (WHERE direction='out') AS previous
      FROM transactions
      WHERE user_id=${user} AND status='confirmed'
        AND transaction_date >= ((${start}::date-interval '1 month') AT TIME ZONE ${tz})
        AND transaction_date < ((${start}::date+interval '1 month') AT TIME ZONE ${tz})
        AND ((direction='out' AND transaction_date < (${start}::timestamp AT TIME ZONE ${tz}))
          OR (direction='in' AND transaction_date >= (${start}::timestamp AT TIME ZONE ${tz})))`),
    db.execute<{
      kind: "category" | "day" | "month";
      categoryId: string | null;
      categoryName: string | null;
      color: string | null;
      icon: string | null;
      date: string | null;
      spent: string | null;
    }>(sql`
      WITH entries AS (
        SELECT amount, category_id, (transaction_date AT TIME ZONE ${tz})::date AS local_day
        FROM transactions WHERE user_id=${user} AND status='confirmed' AND direction='out'
          AND transaction_date >= (${start}::timestamp AT TIME ZONE ${tz})
          AND transaction_date < ((${start}::date+interval '1 month') AT TIME ZONE ${tz})
      ), grouped AS (
        SELECT CASE WHEN grouping(category_id)=0 THEN 'category'
                    WHEN grouping(local_day)=0 THEN 'day' ELSE 'month' END AS kind,
          category_id, local_day, sum(amount) AS spent
        FROM entries GROUP BY GROUPING SETS ((), (category_id), (local_day))
      )
      SELECT kind, category_id AS "categoryId", c.name AS "categoryName", c.color, c.icon,
        to_char(local_day,'YYYY-MM-DD') AS date, spent
      FROM grouped LEFT JOIN categories c ON c.id=category_id AND c.user_id=${user}
      ORDER BY spent DESC, category_id`),
  ]);
  const totalSpent = Number(
    aggregates.rows.find((r) => r.kind === "month")!.spent,
  );
  const previousMonthSpent = Number(totals.rows[0].previous);
  const days = new Map(
    aggregates.rows
      .filter((r) => r.kind === "day")
      .map((r) => [r.date, Number(r.spent)]),
  );
  const length = new Date(
    Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5)), 0),
  ).getUTCDate();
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
    byCategory: aggregates.rows
      .filter((r) => r.kind === "category")
      .map((r) => ({
        categoryId: r.categoryId,
        categoryName: r.categoryName ?? "Khác",
        icon: r.icon ?? "tag",
        color: r.color ?? "#64748B",
        total: Number(r.spent),
        percent: totalSpent
          ? Math.round((Number(r.spent) * 10000) / totalSpent) / 100
          : 0,
      })),
    dailyTrend: Array.from({ length }, (_, i) => {
      const date = period + "-" + String(i + 1).padStart(2, "0");
      return { date, total: days.get(date) ?? 0 };
    }),
  };
}
export const overview = memo((user, period) =>
  loadOverview(user, period, budgetSummary),
);
export function statsRoutes(app: FastifyInstance) {
  app.get("/stats/overview", async (req) =>
    ok(await overview(uid(req), queryMonth(req))),
  );
}
