import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { idOf, ok, month, uid, today, money } from "../../utils/api.js";
import { overview } from "../stats/index.js";
import { ask, comment, limitAI } from "./ai.js";
import { reviewGoal } from "./goals.js";

export async function spending(user: string, period: string) {
  const s = await overview(user, period);
  const categories = new Map<string, string>();
  for (const c of s.byCategory)
    if (c.categoryId) categories.set(c.categoryId, c.categoryName);
  for (const b of s.categoryBudgets)
    if (b.categoryId && b.categoryName)
      categories.set(b.categoryId, b.categoryName);
  const ids = [null, ...categories.keys()];
  const groups = ids.map((id, index) => {
    const b =
      id === null
        ? s.overallBudget
        : s.categoryBudgets.find((b) => b.categoryId === id);
    return {
      index,
      name: id === null ? "Chung cả tháng" : categories.get(id),
      spent:
        id === null
          ? s.totalSpent
          : (s.byCategory.find((c) => c.categoryId === id)?.total ?? 0),
      budget: b?.amountLimit,
      type: b?.budgetType,
    };
  });
  return {
    ids,
    groups,
    summary: {
      today: today(),
      month: period,
      previousMonth: s.previousMonthSpent,
      total: s.totalSpent,
      groups: groups.slice(0, 60),
      daily: s.dailyTrend.filter((d) => d.total > 0),
    },
  };
}
export function adviceRoutes(app: FastifyInstance) {
  app.post("/goals/:id/review", async (req) => {
    z.strictObject({}).parse(req.body ?? {});
    return ok(await reviewGoal(uid(req), idOf(req)));
  });
  app.post("/ai/spending", async (req) => {
    const { month: period } = z.strictObject({ month }).parse(req.body);
    limitAI(uid(req));
    const { ids, groups, summary } = await spending(uid(req), period);
    const result = await ask(
      'Phân tích chi tiêu đã xác nhận bằng VND, tỷ trọng, ngày chi nhiều, so tháng trước, tính đến số ngày đã qua. Không suy đoán thu nhập. Đề xuất hành động và hạn mức chi tối đa theo index của groups (0 là chung). Bỏ qua mục tiêu tối thiểu min. Khi ít dữ liệu, nêu rõ và không bịa hạn mức. Trả JSON {"summary":"nhận xét","suggestions":["1-4 việc"],"budgets":[{"index":0,"amountLimit":số nguyên VND dương,"reason":"căn cứ"}]} tối đa 5 hạn mức, mỗi nhóm một lần.',
      summary,
      z.strictObject({
        summary: comment,
        suggestions: z.array(comment).min(1).max(4),
        budgets: z
          .array(
            z.strictObject({
              index: z
                .number()
                .int()
                .min(0)
                .max(summary.groups.length - 1),
              amountLimit: money,
              reason: comment,
            }),
          )
          .max(5),
      }),
    );
    return ok({
      ...result,
      budgets: result.budgets
        .filter(
          (b, i, a) =>
            groups[b.index].type !== "min" &&
            a.findIndex((v) => v.index === b.index) === i,
        )
        .map((b) => ({
          ...b,
          categoryId: ids[b.index],
          categoryName: groups[b.index].name,
        })),
    });
  });
}
