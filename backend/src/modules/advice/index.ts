import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { idOf, ok, month, uid, money } from "../../utils/api.js";
import { loadOverview } from "../stats/index.js";
import { analyze, reportCache } from "./analysis.js";
import { ask, comment } from "./ai.js";
import { reviewGoal } from "./goals.js";

// Accept digit strings without coercing null, booleans, units or decimals.
const wholeNumber = z.union([
  z.number(),
  z.string().trim().regex(/^\d+$/).transform(Number),
]);

export async function spending(user: string, period: string) {
  const s = await loadOverview(user, period);
  const categories = new Map<string, string>();
  for (const c of s.byCategory)
    if (c.categoryId) categories.set(c.categoryId, c.categoryName);
  for (const b of s.categoryBudgets)
    if (b.categoryId && b.categoryName)
      categories.set(b.categoryId, b.categoryName);
  const spentById = new Map(s.byCategory.map((c) => [c.categoryId, c.total]));
  const budgetById = new Map(s.categoryBudgets.map((b) => [b.categoryId, b]));
  const ids = [null, ...categories.keys()].slice(0, 60);
  const groups = ids.map((id, index) => {
    const b = id === null ? s.overallBudget : budgetById.get(id);
    return {
      index,
      name: id === null ? "Chung cả tháng" : categories.get(id),
      spent: id === null ? s.totalSpent : (spentById.get(id) ?? 0),
      budget: b?.amountLimit,
      type: b?.budgetType,
    };
  });
  return {
    ids,
    groups,
    summary: {
      month: period,
      previousMonth: s.previousMonthSpent,
      total: s.totalSpent,
      groups: groups.map((g) => ({
        ...g,
        ...(g.type === "max" && g.budget && { remaining: g.budget - g.spent }),
      })),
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
    const user = uid(req);
    const { ids, groups, summary } = await spending(user, period);
    const cache = reportCache(user, "spending:" + period, {
      ids,
      summary,
    });
    const result = await analyze(user, cache, async () => {
      const proposal = z.object({
        index: wholeNumber.pipe(
          z
            .number()
            .int()
            .min(0)
            .max(summary.groups.length - 1),
        ),
        amountLimit: wholeNumber.pipe(money),
        reason: comment,
      });
      const advice = await ask(
        'Chi tiêu tháng bằng VND. Chỉ ra vấn đề lớn nhất kèm số tiền, ưu tiên nhóm vượt trần (remaining âm). Đưa 1-2 lệnh cụ thể, mạnh dạn như "Dừng mua quần áo đến hết tháng", kèm mức cắt hoặc việc làm ngay. Không kể lại số liệu, không khuyên chung chung, không suy đoán thu nhập hay số ngày đã trôi qua. Nếu thiếu dữ liệu, yêu cầu một việc để bổ sung. JSON {"summary":"một kết luận","suggestions":["hành động"],"budgets":[]}. Chỉ đề xuất tối đa một hạn mức tối đa cho TOÀN THÁNG khi có căn cứ rõ ràng, dạng {"index":0,"amountLimit":số nguyên VND,"reason":"căn cứ"}. Bỏ qua min, nhóm vượt trần và nhóm chưa chi. Không tăng hạn mức, không dùng số dư hoặc giữ nguyên hạn mức.',
        summary,
        z.object({
          summary: comment,
          suggestions: z.array(comment).min(1),
          budgets: z.array(proposal.nullable().catch(null)).catch([]),
        }),
      );
      const budget = advice.budgets.find((item) => {
        if (!item) return false;
        const { index, amountLimit } = item;
        const g = groups[index];
        if (
          g.type === "min" ||
          !g.spent ||
          amountLimit < 1000 ||
          amountLimit <= g.spent
        )
          return false;
        return (
          !g.budget ||
          (amountLimit < g.budget && amountLimit !== g.budget - g.spent)
        );
      });
      // Calculate the largest overrun from the ledger, even if the model
      // starts its answer with a recap or makes an arithmetic mistake.
      const worst = summary.groups.reduce((a, b) =>
        (b.remaining ?? 0) < (a.remaining ?? 0) ? b : a,
      );
      const headline =
        worst.remaining != null && worst.remaining < 0
          ? `${worst.name} đã vượt hạn mức ${(-worst.remaining).toLocaleString("vi-VN")}đ.`
          : advice.summary;
      return {
        summary: headline,
        suggestions: [...new Set(advice.suggestions)]
          .filter((item) => item !== headline)
          .slice(0, 2),
        budgets: budget
          ? [
              {
                ...budget,
                categoryId: ids[budget.index],
                categoryName: groups[budget.index].name,
              },
            ]
          : [],
      };
    });
    return ok(result);
  });
}
