import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type Tx } from "../../config/db.js";
import { goals } from "../../db/schema.js";
import { ApiError, lockUser, required, today } from "../../utils/api.js";
import { analyze } from "./analysis.js";
import { ask, comment } from "./ai.js";

type Goal = typeof goals.$inferSelect;
const evaluation = z.strictObject({
  progress: z.number().int().min(0).max(100),
  ready: z.boolean(),
  reason: comment,
  nextStep: comment,
});
export async function loadGoals(user: string, conn: Tx | typeof db = db) {
  return conn
    .select()
    .from(goals)
    .where(eq(goals.userId, user))
    .orderBy(goals.sortOrder, goals.priority, goals.createdAt, goals.id);
}
export function tree(rows: Goal[], id: string) {
  const root = required(
    rows.find((g) => g.id === id && g.scope === "long_term"),
  );
  const children = new Map<string, Goal[]>();
  for (const row of rows)
    if (row.parentId) {
      const list = children.get(row.parentId) ?? [];
      list.push(row);
      children.set(row.parentId, list);
    }
  const branch = [root];
  for (const item of branch) branch.push(...(children.get(item.id) ?? []));
  const steps = branch.slice(1);
  return {
    root,
    steps,
    done: steps.filter((g) => g.isCompleted).length,
    fingerprint: createHash("sha256")
      .update(JSON.stringify(branch))
      .digest("hex"),
  };
}
export async function withReviews(
  user: string,
  rows: Goal[],
  conn: Tx | typeof db = db,
) {
  const saved = await conn.execute<{
    goal_id: string;
    fingerprint: string;
    result: z.infer<typeof evaluation>;
  }>(sql`
 SELECT r.* FROM goal_reviews r JOIN goals g ON g.id=r.goal_id WHERE g.user_id=${user}`);
  const reviews = new Map(saved.rows.map((r) => [r.goal_id, r]));
  return rows.map((g) => {
    if (g.scope !== "long_term") return { ...g, review: null };
    const t = tree(rows, g.id),
      entry = reviews.get(g.id);
    return {
      ...g,
      steps: { done: t.done, total: t.steps.length },
      review: entry?.fingerprint === t.fingerprint ? entry.result : null,
    };
  });
}
export async function reviewGoal(user: string, id: string) {
  const t = tree(await loadGoals(user), id);
  const evidence = (g: Goal) => ({
    title: g.title,
    note: g.note,
    period: g.periodKey,
    scope: g.scope,
    done: g.isCompleted,
    completed: g.completedAt,
  });
  const titles = new Map(t.steps.map((g) => [g.id, g.title]));
  return analyze(
    user,
    {
      async read(tx) {
        const saved = await tx.execute<{ result: unknown }>(sql`
        SELECT result FROM goal_reviews WHERE goal_id=${t.root.id} AND fingerprint=${t.fingerprint}`);
        return saved.rows[0]?.result;
      },
      async write(tx, result) {
        const current = tree(await loadGoals(user, tx), id);
        if (current.fingerprint !== t.fingerprint)
          throw new ApiError(
            409,
            "GOAL_CHANGED",
            "Tiến độ đã thay đổi. Hãy đánh giá lại.",
          );
        await tx.execute(sql`INSERT INTO goal_reviews(goal_id,fingerprint,result) VALUES (${id},${t.fingerprint},${JSON.stringify(result)}::jsonb)
        ON CONFLICT(goal_id) DO UPDATE SET fingerprint=excluded.fingerprint,result=excluded.result`);
      },
    },
    async () => {
      const result = await ask(
        'Đánh giá mục tiêu dài hạn theo kết quả thực tế và mức liên quan của từng bước tháng, ngày. Chỉ cho ready=true khi bằng chứng đã đủ để kết luận đạt mục tiêu lớn, không dựa vào số ô đã tích đơn thuần. Bước không liên quan hoặc thiếu bằng chứng thì chưa đạt. Nói thẳng điểm nghẽn lớn nhất hoặc bằng chứng quyết định. Ra một yêu cầu làm ngay có kết quả đo được để đạt mục tiêu, không lặp lại tiến độ, không động viên chung chung. Nếu đã đạt, chỉ cách kiểm chứng hoặc duy trì. JSON {"progress":số nguyên 0-100,"ready":boolean,"reason":"lý do","nextStep":"bước tiếp theo"}.',
        {
          today: today(),
          goal: evidence(t.root),
          total: t.steps.length,
          done: t.done,
          steps: t.steps.slice(-120).map((g) => ({
            ...evidence(g),
            parent: titles.get(g.parentId!),
            note: g.note?.slice(0, 240),
          })),
        },
        evaluation,
      );
      if (!t.done) {
        result.ready = false;
        result.progress = 0;
        result.reason = "Chưa có mục tiêu con nào được đánh dấu hoàn thành.";
      }
      return result;
    },
  );
}
