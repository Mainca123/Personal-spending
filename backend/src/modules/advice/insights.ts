import { pool } from "../../config/db.js";
import { env } from "../../config/env.js";
import { today } from "../../utils/api.js";
import { loadOverview } from "../stats/index.js";

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthDateRange(monthKey: string): { start: string; end: string } {
  return {
    start: `${monthKey}-01`,
    end: `${shiftMonth(monthKey, 1)}-01`,
  };
}

function daysInMonthOf(monthKey: string): number {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export interface SpendingVisuals {
  month: string;
  pace: {
    daysInMonth: number;
    daysElapsed: number;
    daysRemaining: number;
    isPastMonth: boolean;
    isFutureMonth: boolean;
    totalSpent: number;
    overallBudget: number | null;
    overallBudgetType: "max" | "min" | null;
    avgDailySpent: number;
    projectedTotal: number;
    projectedDelta: number | null;
    safeDailyBudget: number | null;
    cumulativeSeries: Array<{
      day: number;
      date: string;
      actual: number | null;
      projected: number | null;
      ideal: number | null;
    }>;
  };
  habits: {
    byWeekday: Array<{ label: string; isoDow: number; total: number; count: number }>;
    byTimeOfDay: Array<{ key: string; label: string; total: number; count: number }>;
    weekdayAvg: number;
    weekendAvg: number;
    weekendRatio: number | null;
    smallLeaks: {
      threshold: number;
      count: number;
      total: number;
      sharePercent: number;
    };
    peakWeekday: string | null;
    peakTimeOfDay: string | null;
  };
  monthlyTrend: {
    months: Array<{ month: string; label: string; total: number; isCurrent: boolean }>;
    avgPrevious3m: number;
    changePercent: number | null;
  };
  categories: Array<{
    categoryId: string | null;
    categoryName: string;
    color: string;
    spent: number;
    budget: number | null;
    budgetType: "max" | "min" | null;
    avg3m: number;
    remaining: number | null;
    projected: number;
    txCount: number;
  }>;
  groupSummary: {
    groupCount: number;
    paidForGroups: number;
    myGroupShare: number;
    netBalance: number;
    effectiveTotal: number;
    unsettledMonthsCount: number;
    groups: Array<{
      id: string;
      name: string;
      paid: number;
      owed: number;
      balance: number;
    }>;
  };
  receiptHighlights: {
    enabled: boolean;
    topMerchants: Array<{ name: string; count: number; total: number }>;
    topItems: Array<{ name: string; count: number; total: number }>;
  };
  discipline: {
    activeGoalsCount: number;
    completedGoalsCount: number;
    avgGoalProgress: number;
    minBudgetsMissing: Array<{ name: string; missing: number; target: number; spent: number }>;
    currentStreak: number;
    longestStreak: number;
    totalPoints: number;
  };
}

const WEEKDAY_LABELS: Record<number, string> = {
  1: "T2",
  2: "T3",
  3: "T4",
  4: "T5",
  5: "T6",
  6: "T7",
  7: "CN",
};

const TIME_SLOTS = [
  { key: "morning", label: "Sáng (5–11h)" },
  { key: "noon", label: "Trưa (11–14h)" },
  { key: "afternoon", label: "Chiều (14–18h)" },
  { key: "evening", label: "Tối (18–5h)" },
] as const;

export async function buildSpendingInsightsData(
  userId: string,
  period: string,
  includeReceipts: boolean,
) {
  const tz = env.APP_TIMEZONE;
  const nowDay = today();
  const currentMonth = nowDay.slice(0, 7);
  const { start, end } = monthDateRange(period);
  const prev3Start = `${shiftMonth(period, -3)}-01`;
  const daysInMonth = daysInMonthOf(period);
  const isPastMonth = period < currentMonth;
  const isFutureMonth = period > currentMonth;
  const todayDayNum = Number(nowDay.slice(8, 10));
  const daysElapsed = isPastMonth
    ? daysInMonth
    : isFutureMonth
      ? 0
      : Math.min(daysInMonth, Math.max(1, todayDayNum));
  const daysRemaining = Math.max(0, daysInMonth - daysElapsed);

  const [
    overview,
    weekdayRes,
    slotRes,
    smallLeakRes,
    trendRes,
    catHistRes,
    catCountRes,
    groupListRes,
    groupSpentRes,
    groupOwedRes,
    unsettledRes,
    receiptTxRes,
    goalsRes,
    reflectionRes,
  ] = await Promise.all([
    loadOverview(userId, period),
    pool.query<{ dow: number; total: string; cnt: string }>(
      `SELECT extract(isodow FROM (transaction_date AT TIME ZONE $4))::int AS dow,
              coalesce(sum(amount), 0)::text AS total,
              count(*)::text AS cnt
       FROM transactions
       WHERE user_id = $1 AND direction = 'out' AND status = 'confirmed'
         AND transaction_date >= ($2::timestamp AT TIME ZONE $4)
         AND transaction_date < ($3::timestamp AT TIME ZONE $4)
       GROUP BY 1`,
      [userId, start, end, tz],
    ),
    pool.query<{ slot: string; total: string; cnt: string }>(
      `SELECT CASE
                WHEN extract(hour FROM (transaction_date AT TIME ZONE $4)) BETWEEN 5 AND 10 THEN 'morning'
                WHEN extract(hour FROM (transaction_date AT TIME ZONE $4)) BETWEEN 11 AND 13 THEN 'noon'
                WHEN extract(hour FROM (transaction_date AT TIME ZONE $4)) BETWEEN 14 AND 17 THEN 'afternoon'
                ELSE 'evening'
              END AS slot,
              coalesce(sum(amount), 0)::text AS total,
              count(*)::text AS cnt
       FROM transactions
       WHERE user_id = $1 AND direction = 'out' AND status = 'confirmed'
         AND transaction_date >= ($2::timestamp AT TIME ZONE $4)
         AND transaction_date < ($3::timestamp AT TIME ZONE $4)
       GROUP BY 1`,
      [userId, start, end, tz],
    ),
    pool.query<{ cnt: string; total: string }>(
      `SELECT count(*)::text AS cnt, coalesce(sum(amount), 0)::text AS total
       FROM transactions
       WHERE user_id = $1 AND direction = 'out' AND status = 'confirmed'
         AND amount < 50000
         AND transaction_date >= ($2::timestamp AT TIME ZONE $4)
         AND transaction_date < ($3::timestamp AT TIME ZONE $4)`,
      [userId, start, end, tz],
    ),
    pool.query<{ mk: string; total: string }>(
      `SELECT to_char(transaction_date AT TIME ZONE $4, 'YYYY-MM') AS mk,
              coalesce(sum(amount), 0)::text AS total
       FROM transactions
       WHERE user_id = $1 AND direction = 'out' AND status = 'confirmed'
         AND transaction_date >= ($2::timestamp AT TIME ZONE $4)
         AND transaction_date < ($3::timestamp AT TIME ZONE $4)
       GROUP BY 1`,
      [userId, prev3Start, end, tz],
    ),
    pool.query<{ category_id: string | null; total: string }>(
      `SELECT category_id, coalesce(sum(amount), 0)::text AS total
       FROM transactions
       WHERE user_id = $1 AND direction = 'out' AND status = 'confirmed'
         AND transaction_date >= ($2::timestamp AT TIME ZONE $4)
         AND transaction_date < ($3::timestamp AT TIME ZONE $4)
       GROUP BY 1`,
      [userId, prev3Start, start, tz],
    ),
    pool.query<{ category_id: string | null; cnt: string }>(
      `SELECT category_id, count(*)::text AS cnt
       FROM transactions
       WHERE user_id = $1 AND direction = 'out' AND status = 'confirmed'
         AND transaction_date >= ($2::timestamp AT TIME ZONE $4)
         AND transaction_date < ($3::timestamp AT TIME ZONE $4)
       GROUP BY 1`,
      [userId, start, end, tz],
    ),
    pool.query<{ id: string; name: string }>(
      `SELECT g.id, g.name
       FROM groups g
       JOIN group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = $1`,
      [userId],
    ),
    pool.query<{ group_id: string; my_paid: string }>(
      `SELECT e.group_id, coalesce(sum(e.amount), 0)::text AS my_paid
       FROM group_expenses e
       JOIN group_members gm ON gm.group_id = e.group_id AND gm.user_id = $1
       WHERE e.paid_by = $1
         AND e.expense_date >= $2::date AND e.expense_date < $3::date
       GROUP BY e.group_id`,
      [userId, start, end],
    ),
    pool.query<{ group_id: string; my_owed: string }>(
      `SELECT e.group_id, coalesce(sum(s.share_amount), 0)::text AS my_owed
       FROM group_expenses e
       JOIN group_members gm ON gm.group_id = e.group_id AND gm.user_id = $1
       JOIN group_expense_splits s ON s.expense_id = e.id AND s.user_id = $1
       WHERE e.expense_date >= $2::date AND e.expense_date < $3::date
       GROUP BY e.group_id`,
      [userId, start, end],
    ),
    pool.query<{ cnt: string }>(
      `SELECT count(*)::text AS cnt
       FROM (
         SELECT DISTINCT e.group_id, to_char(e.expense_date, 'YYYY-MM') AS mk
         FROM group_expenses e
         JOIN group_members gm ON gm.group_id = e.group_id AND gm.user_id = $1
         LEFT JOIN group_month_settlements s
           ON s.group_id = e.group_id AND s.month_key = to_char(e.expense_date, 'YYYY-MM')
         WHERE coalesce(s.status, 'OPEN') <> 'CLOSED'
       ) x`,
      [userId],
    ),
    includeReceipts
      ? pool.query<{
          receipt_details: {
            merchant?: string;
            items?: Array<{ name: string; quantity?: number; amount: number }>;
          } | null;
        }>(
          `SELECT receipt_details
           FROM transactions
           WHERE user_id = $1 AND direction = 'out' AND status = 'confirmed'
             AND receipt_details IS NOT NULL
             AND transaction_date >= ($2::timestamp AT TIME ZONE $4)
             AND transaction_date < ($3::timestamp AT TIME ZONE $4)
           LIMIT 200`,
          [userId, start, end, tz],
        )
      : Promise.resolve({ rows: [] as Array<{ receipt_details: null }> }),
    pool.query<{
      is_completed: boolean;
      completion_percent: number;
    }>(
      `SELECT is_completed, completion_percent
       FROM goals
       WHERE user_id = $1 AND (scope = 'long_term' OR period_key = $2)`,
      [userId, period],
    ),
    pool.query<{
      current_streak: number;
      longest_streak: number;
      total_points: number;
      last_qualified_date: string | null;
    }>(
      `SELECT current_streak, longest_streak, total_points,
              to_char(last_qualified_date, 'YYYY-MM-DD') AS last_qualified_date
       FROM user_reflection_stats
       WHERE user_id = $1`,
      [userId],
    ),
  ]);

  // 1. Pace & Cumulative Projection
  const dailyMap = new Map(
    overview.dailyTrend.map((d) => [Number(d.date.slice(8, 10)), d.total]),
  );
  const overallBudget = overview.overallBudget?.amountLimit ?? null;
  const overallBudgetType = overview.overallBudget?.budgetType ?? null;
  const avgDailySpent =
    daysElapsed > 0 ? Math.round(overview.totalSpent / daysElapsed) : 0;
  // Guard day 1–2 spikes from producing absurd projections.
  const projectionBasis = Math.max(daysElapsed, isFutureMonth ? 1 : 3);
  const projectedTotal = isPastMonth
    ? overview.totalSpent
    : isFutureMonth
      ? 0
      : Math.round((overview.totalSpent / projectionBasis) * daysInMonth);
  const projectedDelta =
    overallBudget !== null && overallBudgetType !== "min"
      ? projectedTotal - overallBudget
      : null;
  const safeDailyBudget =
    !isPastMonth &&
    !isFutureMonth &&
    daysRemaining > 0 &&
    overallBudget !== null &&
    overallBudgetType !== "min"
      ? Math.max(0, Math.round((overallBudget - overview.totalSpent) / daysRemaining))
      : null;

  let runningActual = 0;
  const cumulativeSeries: SpendingVisuals["pace"]["cumulativeSeries"] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${period}-${String(d).padStart(2, "0")}`;
    const ideal =
      overallBudget !== null
        ? Math.round((overallBudget / daysInMonth) * d)
        : null;
    if (d <= daysElapsed) {
      runningActual += dailyMap.get(d) ?? 0;
      cumulativeSeries.push({
        day: d,
        date: dateStr,
        actual: runningActual,
        projected: d === daysElapsed && !isPastMonth ? runningActual : null,
        ideal,
      });
    } else {
      const proj =
        !isPastMonth && !isFutureMonth
          ? Math.round(
              runningActual +
                ((projectedTotal - runningActual) / Math.max(1, daysRemaining)) *
                  (d - daysElapsed),
            )
          : null;
      cumulativeSeries.push({
        day: d,
        date: dateStr,
        actual: null,
        projected: proj,
        ideal,
      });
    }
  }

  // 2. Habits (weekday, time slot, small leaks)
  const weekdayMap = new Map(
    weekdayRes.rows.map((r) => [
      r.dow,
      { total: Number(r.total), count: Number(r.cnt) },
    ]),
  );
  const byWeekday = [1, 2, 3, 4, 5, 6, 7].map((dow) => ({
    isoDow: dow,
    label: WEEKDAY_LABELS[dow],
    total: weekdayMap.get(dow)?.total ?? 0,
    count: weekdayMap.get(dow)?.count ?? 0,
  }));
  const weekdaySum = byWeekday
    .filter((w) => w.isoDow <= 5)
    .reduce((s, w) => s + w.total, 0);
  const weekendSum = byWeekday
    .filter((w) => w.isoDow >= 6)
    .reduce((s, w) => s + w.total, 0);
  const weekdayAvg = Math.round(weekdaySum / 5);
  const weekendAvg = Math.round(weekendSum / 2);
  const weekendRatio =
    weekdayAvg > 0 ? Math.round((weekendAvg / weekdayAvg) * 10) / 10 : null;
  const peakDay = [...byWeekday].sort((a, b) => b.total - a.total)[0];

  const slotMap = new Map(
    slotRes.rows.map((r) => [
      r.slot,
      { total: Number(r.total), count: Number(r.cnt) },
    ]),
  );
  const byTimeOfDay = TIME_SLOTS.map((s) => ({
    key: s.key,
    label: s.label,
    total: slotMap.get(s.key)?.total ?? 0,
    count: slotMap.get(s.key)?.count ?? 0,
  }));
  const peakSlot = [...byTimeOfDay].sort((a, b) => b.total - a.total)[0];

  const smallCount = Number(smallLeakRes.rows[0]?.cnt ?? 0);
  const smallTotal = Number(smallLeakRes.rows[0]?.total ?? 0);
  const smallShare =
    overview.totalSpent > 0
      ? Math.round((smallTotal / overview.totalSpent) * 100)
      : 0;

  // 3. 4-Month Trend & Categories
  const trendMap = new Map(trendRes.rows.map((r) => [r.mk, Number(r.total)]));
  const monthKeys = [-3, -2, -1, 0].map((d) => shiftMonth(period, d));
  const monthlyTrendArr = monthKeys.map((mk) => ({
    month: mk,
    label: `T${Number(mk.slice(5))}`,
    total: mk === period ? overview.totalSpent : (trendMap.get(mk) ?? 0),
    isCurrent: mk === period,
  }));
  const prev3Totals = monthlyTrendArr.slice(0, 3).map((m) => m.total);
  const activePrevMonths = prev3Totals.filter((n) => n > 0);
  const avgPrevious3m = activePrevMonths.length
    ? Math.round(
        activePrevMonths.reduce((a, b) => a + b, 0) / activePrevMonths.length,
      )
    : 0;
  const changePercent =
    avgPrevious3m > 0
      ? Math.round(((overview.totalSpent - avgPrevious3m) / avgPrevious3m) * 100)
      : null;

  const histByCat = new Map<string | null, number>(
    catHistRes.rows.map((r) => [r.category_id, Math.round(Number(r.total) / 3)]),
  );
  const cntByCat = new Map<string | null, number>(
    catCountRes.rows.map((r) => [r.category_id, Number(r.cnt)]),
  );
  const catMeta = new Map<
    string,
    { name: string; color: string; spent: number }
  >();
  for (const c of overview.byCategory) {
    if (c.categoryId) {
      catMeta.set(c.categoryId, {
        name: c.categoryName,
        color: c.color,
        spent: c.total,
      });
    }
  }
  const budgetByCat = new Map(
    overview.categoryBudgets.map((b) => [b.categoryId, b]),
  );
  for (const b of overview.categoryBudgets) {
    if (b.categoryId && !catMeta.has(b.categoryId)) {
      catMeta.set(b.categoryId, {
        name: b.categoryName || "Danh mục",
        color: "#6b8f84",
        spent: 0,
      });
    }
  }

  const ids: Array<string | null> = [null, ...catMeta.keys()].slice(0, 60);
  const categories: SpendingVisuals["categories"] = ids.map((id) => {
    if (id === null) {
      return {
        categoryId: null,
        categoryName: "Chung cả tháng",
        color: "#125c4b",
        spent: overview.totalSpent,
        budget: overallBudget,
        budgetType: overallBudgetType,
        avg3m: avgPrevious3m,
        remaining:
          overallBudget !== null ? overallBudget - overview.totalSpent : null,
        projected: projectedTotal,
        txCount: Array.from(cntByCat.values()).reduce((a, b) => a + b, 0),
      };
    }
    const meta = catMeta.get(id)!;
    const b = budgetByCat.get(id);
    const proj = isPastMonth
      ? meta.spent
      : isFutureMonth
        ? 0
        : Math.round((meta.spent / projectionBasis) * daysInMonth);
    return {
      categoryId: id,
      categoryName: meta.name,
      color: meta.color,
      spent: meta.spent,
      budget: b?.amountLimit ?? null,
      budgetType: b?.budgetType ?? null,
      avg3m: histByCat.get(id) ?? 0,
      remaining: b ? b.amountLimit - meta.spent : null,
      projected: proj,
      txCount: cntByCat.get(id) ?? 0,
    };
  });

  // 4. Groups summary
  const gPaidMap = new Map(
    groupSpentRes.rows.map((r) => [r.group_id, Number(r.my_paid)]),
  );
  const gOwedMap = new Map(
    groupOwedRes.rows.map((r) => [r.group_id, Number(r.my_owed)]),
  );
  const groupItems = groupListRes.rows.map((g) => {
    const paid = gPaidMap.get(g.id) ?? 0;
    const owed = gOwedMap.get(g.id) ?? 0;
    return { id: g.id, name: g.name, paid, owed, balance: paid - owed };
  });
  const paidForGroups = groupItems.reduce((s, g) => s + g.paid, 0);
  const myGroupShare = groupItems.reduce((s, g) => s + g.owed, 0);

  // 5. Optional Receipt Highlights (aggregated top items/merchants only)
  const merchantMap = new Map<string, { count: number; total: number }>();
  const itemMap = new Map<string, { count: number; total: number }>();
  if (includeReceipts) {
    for (const row of receiptTxRes.rows) {
      const details = row.receipt_details;
      if (!details) continue;
      const items = Array.isArray(details.items) ? details.items : [];
      const rowTotal = items.reduce(
        (s, it) => s + Math.max(0, Math.round(Number(it.amount) || 0)),
        0,
      );
      const merchant = details.merchant?.trim();
      if (merchant) {
        const key = merchant.slice(0, 48);
        const cur = merchantMap.get(key) ?? { count: 0, total: 0 };
        cur.count += 1;
        cur.total += rowTotal;
        merchantMap.set(key, cur);
      }
      for (const it of items) {
        const name = it.name?.trim();
        const amt = Math.round(Number(it.amount) || 0);
        if (!name || amt <= 0) continue;
        if (/điều chỉnh|tách sang nhóm|giảm giá|thuế|phí/i.test(name)) continue;
        const key = name.slice(0, 48);
        const cur = itemMap.get(key) ?? { count: 0, total: 0 };
        cur.count += 1;
        cur.total += amt;
        itemMap.set(key, cur);
      }
    }
  }
  const topMerchants = Array.from(merchantMap, ([name, v]) => ({
    name,
    ...v,
  }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);
  const topItems = Array.from(itemMap, ([name, v]) => ({ name, ...v }))
    .sort((a, b) => b.count - a.count || b.total - a.total)
    .slice(0, 8);

  // 6. Discipline (goals, min budgets, reflection streak)
  const activeGoals = goalsRes.rows.filter((g) => !g.is_completed);
  const completedGoalsCount = goalsRes.rows.length - activeGoals.length;
  const avgGoalProgress = activeGoals.length
    ? Math.round(
        activeGoals.reduce((s, g) => s + g.completion_percent, 0) /
          activeGoals.length,
      )
    : 0;
  const minBudgetsMissing = categories
    .filter((c) => c.budgetType === "min" && c.budget !== null && c.spent < c.budget)
    .map((c) => ({
      name: c.categoryName,
      missing: c.budget! - c.spent,
      target: c.budget!,
      spent: c.spent,
    }));

  const refRow = reflectionRes.rows[0];
  const yesterday = new Date(Date.parse(nowDay + "T00:00:00Z") - 86400_000)
    .toISOString()
    .slice(0, 10);
  const streakActive = Boolean(
    refRow?.last_qualified_date && refRow.last_qualified_date >= yesterday,
  );

  const visuals: SpendingVisuals = {
    month: period,
    pace: {
      daysInMonth,
      daysElapsed,
      daysRemaining,
      isPastMonth,
      isFutureMonth,
      totalSpent: overview.totalSpent,
      overallBudget,
      overallBudgetType,
      avgDailySpent,
      projectedTotal,
      projectedDelta,
      safeDailyBudget,
      cumulativeSeries,
    },
    habits: {
      byWeekday,
      byTimeOfDay,
      weekdayAvg,
      weekendAvg,
      weekendRatio,
      smallLeaks: {
        threshold: 50000,
        count: smallCount,
        total: smallTotal,
        sharePercent: smallShare,
      },
      peakWeekday: peakDay && peakDay.total > 0 ? peakDay.label : null,
      peakTimeOfDay: peakSlot && peakSlot.total > 0 ? peakSlot.label : null,
    },
    monthlyTrend: {
      months: monthlyTrendArr,
      avgPrevious3m,
      changePercent,
    },
    categories,
    groupSummary: {
      groupCount: groupItems.length,
      paidForGroups,
      myGroupShare,
      netBalance: paidForGroups - myGroupShare,
      effectiveTotal: overview.totalSpent + myGroupShare,
      unsettledMonthsCount: Number(unsettledRes.rows[0]?.cnt ?? 0),
      groups: groupItems,
    },
    receiptHighlights: {
      enabled: includeReceipts,
      topMerchants,
      topItems,
    },
    discipline: {
      activeGoalsCount: activeGoals.length,
      completedGoalsCount,
      avgGoalProgress,
      minBudgetsMissing,
      currentStreak: streakActive ? (refRow?.current_streak ?? 0) : 0,
      longestStreak: refRow?.longest_streak ?? 0,
      totalPoints: refRow?.total_points ?? 0,
    },
  };

  // Compact factual payload sent to the LLM (no emails, no bank numbers, no raw PII).
  const aiPayload = {
    month: period,
    daysElapsed,
    daysRemaining,
    totalSpent: overview.totalSpent,
    overallBudget,
    overallBudgetType,
    avgDailySpent,
    projectedTotal,
    projectedDelta,
    safeDailyBudget,
    avgPrevious3m,
    changePercentVs3m: changePercent,
    weekdayAvg,
    weekendAvg,
    weekendRatio,
    peakWeekday: visuals.habits.peakWeekday,
    peakTimeOfDay: visuals.habits.peakTimeOfDay,
    smallLeaksUnder50k: visuals.habits.smallLeaks,
    groups: categories.map((c, index) => ({
      index,
      name: c.categoryName,
      spent: c.spent,
      budget: c.budget,
      type: c.budgetType,
      avg3m: c.avg3m,
      remaining: c.remaining,
      projected: c.projected,
      txCount: c.txCount,
    })),
    sharedGroups: visuals.groupSummary.groupCount
      ? {
          count: visuals.groupSummary.groupCount,
          paidForGroups,
          myShare: myGroupShare,
          netBalance: paidForGroups - myGroupShare,
          unsettledMonthsCount: visuals.groupSummary.unsettledMonthsCount,
        }
      : null,
    receiptHighlights: includeReceipts
      ? {
          topMerchants: topMerchants.slice(0, 5),
          topItems: topItems.slice(0, 6),
        }
      : null,
    discipline: visuals.discipline,
  };

  return { ids, visuals, aiPayload };
}
