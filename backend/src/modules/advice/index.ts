import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { idOf, ok, month, uid, money } from "../../utils/api.js";
import { loadOverview } from "../stats/index.js";
import { analyze, reportCache } from "./analysis.js";
import { ask, comment } from "./ai.js";
import { reviewGoal } from "./goals.js";
import { buildSpendingInsightsData } from "./insights.js";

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

const insightTag = z.enum([
  "pace",
  "leak",
  "trend",
  "group",
  "receipt",
  "goal",
]);
const insightSeverity = z.enum(["safe", "warning", "danger"]);

export function adviceRoutes(app: FastifyInstance) {
  app.post("/goals/:id/review", async (req) => {
    z.strictObject({}).parse(req.body ?? {});
    return ok(await reviewGoal(uid(req), idOf(req)));
  });

  // Free instant preview of all visual charts & deterministic metrics (costs 0 AI quota).
  app.get("/ai/spending/preview", async (req) => {
    const q = z
      .strictObject({
        month,
        includeReceipts: z
          .enum(["true", "false"])
          .optional()
          .default("false"),
      })
      .parse(req.query);
    const { visuals } = await buildSpendingInsightsData(
      uid(req),
      q.month,
      q.includeReceipts === "true",
    );
    return ok(visuals);
  });

  app.post("/ai/spending", async (req) => {
    const { month: period, includeReceipts } = z
      .strictObject({
        month,
        includeReceipts: z.boolean().optional().default(false),
      })
      .parse(req.body);
    const user = uid(req);
    const { ids, visuals, aiPayload } = await buildSpendingInsightsData(
      user,
      period,
      includeReceipts,
    );
    const cache = reportCache(user, "spending-v2:" + period, {
      ids,
      includeReceipts,
      aiPayload,
    });
    const result = await analyze(user, cache, async () => {
      const proposal = z.object({
        index: wholeNumber.pipe(
          z
            .number()
            .int()
            .min(0)
            .max(aiPayload.groups.length - 1),
        ),
        amountLimit: wholeNumber.pipe(money),
        reason: comment,
      });
      const insightSchema = z.object({
        tag: insightTag.catch("trend"),
        severity: insightSeverity.catch("warning"),
        title: z.string().trim().min(2).max(120),
        detail: comment,
      });
      const advice = await ask(
        [
          "Bạn là cố vấn tài chính cá nhân tiếng Việt sắc bén, thực tế, trả về JSON thuần.",
          "Dữ liệu đã được backend tính toán chính xác bằng VND. KHÔNG tự bịa số, KHÔNG nhắc lại số liệu khô khan, KHÔNG suy đoán thu nhập.",
          "Hãy khai thác đầy đủ các khía cạnh CÓ dữ liệu: (1) tốc độ chi & ngân sách an toàn mỗi ngày, (2) rò rỉ nhỏ <50k & khung giờ/cuối tuần, (3) xu hướng 3 tháng gần nhất, (4) chi tiêu nhóm ứng hộ/thực chịu (nếu sharedGroups != null), (5) món/cửa hàng lặp lại trên hóa đơn (nếu receiptHighlights != null), (6) mục tiêu/ngân sách tối thiểu min & chuỗi kỷ luật (nếu có).",
          'JSON schema: {"summary":"1 câu kết luận đắt giá","insights":[{"tag":"pace|leak|trend|group|receipt|goal","severity":"safe|warning|danger","title":"tiêu đề ngắn <= 8 từ","detail":"1-2 câu sắc bén có số cụ thể & việc làm ngay"}],"suggestions":["2-3 hành động cụ thể"],"budgets":[{"index":số,"amountLimit":số nguyên VND,"reason":"căn cứ ngắn"}]}.',
          "insights gồm 3-5 thẻ đa dạng tag. budgets tối đa 3 đề xuất hạn mức MAX có căn cứ rõ (dựa trên spent/avg3m/projected), BỎ QUA loại min và nhóm chưa có chi tiêu (spent=0).",
        ].join(" "),
        aiPayload,
        z.object({
          summary: comment,
          insights: z.array(insightSchema.nullable().catch(null)).catch([]),
          suggestions: z.array(comment).min(1),
          budgets: z.array(proposal.nullable().catch(null)).catch([]),
        }),
      );

      // Deduplicate & validate up to 3 actionable max-budget proposals.
      const seenBudgetIdx = new Set<number>();
      const validBudgets = [];
      for (const item of advice.budgets) {
        if (!item || seenBudgetIdx.has(item.index)) continue;
        const g = visuals.categories[item.index];
        if (!g || g.budgetType === "min" || g.spent <= 0) continue;
        if (item.amountLimit < 1000) continue;
        if (g.budget && item.amountLimit === g.budget) continue;
        if (g.budget && item.amountLimit === g.budget - g.spent) continue;
        seenBudgetIdx.add(item.index);
        validBudgets.push({
          ...item,
          categoryId: ids[item.index],
          categoryName: g.categoryName,
          currentBudget: g.budget,
        });
        if (validBudgets.length >= 3) break;
      }

      // Pin exact headline from server calculations when there is a hard overrun or projected overrun.
      const worstOver = visuals.categories
        .filter((c) => c.budgetType === "max" && c.remaining !== null && c.remaining < 0)
        .sort((a, b) => a.remaining! - b.remaining!)[0];
      const headline = worstOver
        ? `${worstOver.categoryName} đã vượt hạn mức ${(-worstOver.remaining!).toLocaleString("vi-VN")}đ.`
        : visuals.pace.projectedDelta !== null && visuals.pace.projectedDelta > 0
          ? `Theo tốc độ hiện tại, cuối tháng có thể vượt ${visuals.pace.projectedDelta.toLocaleString("vi-VN")}đ.`
          : advice.summary;

      const insights = advice.insights
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .slice(0, 5)
        .map((ins) => {
          const action =
            ins.tag === "group"
              ? { actionLabel: "Mở nhóm chi tiêu", actionTo: "/groups" }
              : ins.tag === "goal"
                ? { actionLabel: "Xem mục tiêu", actionTo: "/goals" }
                : ins.tag === "leak" || ins.tag === "receipt"
                  ? { actionLabel: "Mở sổ chi", actionTo: "/expenses" }
                  : { actionLabel: "Xem ngân sách", actionTo: "/budgets" };
          return { ...ins, ...action };
        });

      return {
        summary: headline,
        insights,
        suggestions: [...new Set(advice.suggestions)]
          .filter((item) => item !== headline)
          .slice(0, 3),
        budgets: validBudgets,
        visuals,
      };
    });
    return ok(result);
  });
}
