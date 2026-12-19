import { createHash } from "node:crypto";
import { and, eq, getTableColumns, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type Tx } from "../../config/db.js";
import { goals } from "../../db/schema.js";
import { ApiError, lockUser, required, today } from "../../utils/api.js";
import { analyze } from "./analysis.js";
import { ask, comment } from "./ai.js";

type Goal = typeof goals.$inferSelect;
export function dailyOutcome(g: Goal, day: string) {
  if (g.scope !== "daily" || !g.periodKey) return undefined;
  if (g.isCompleted || g.incompleteReason !== null) return "rated";
  if (g.periodKey < day) return "missed";
  return g.periodKey === day ? "pending" : "planned";
}
export const coaching =
  "Nói như huấn luyện viên thẳng thắn. Chỉ ra khoảng cách giữa cam kết và kết quả bằng một dữ kiện cụ thể. " +
  "Thách người dùng làm một bước vừa sức, nêu hạn và cách kiểm chứng. Ví dụ nếu còn thiếu 4 trang, hãy đọc 4 trang trước khi ngủ và ghi lại một ý. " +
  "Tránh khẩu hiệu, mắng mỏ, suy đoán động cơ. rated là đã chấm theo %, missed là bỏ lỡ chấm nên tính 0% và đã khóa, chưa biết thực tế đã làm gì. " +
  "Không yêu cầu sửa ngày cũ, không coi pending (chưa chấm hôm nay) hay planned (chưa đến ngày) là thất bại.";
const evaluation = z.strictObject({
  progress: z.number().int().min(0).max(100),
  ready: z.boolean(),
  reason: comment,
  nextStep: comment,
});
export async function loadGoals(
  user: string,
  conn: Tx | typeof db = db,
  rootId?: string | string[],
) {
  const branch =
    rootId &&
    sql`${goals.id} IN (
    WITH RECURSIVE descendants(id) AS (
      SELECT id FROM goals WHERE id=ANY(${sql.param(Array.isArray(rootId) ? rootId : [rootId])}::uuid[]) AND user_id=${user}
      UNION
      SELECT child.id FROM goals child JOIN descendants d ON child.parent_id=d.id
      WHERE child.user_id=${user}
    ) SELECT id FROM descendants)`;
  return conn
    .select()
    .from(goals)
    .where(and(eq(goals.userId, user), branch || undefined))
    .orderBy(goals.sortOrder, goals.priority, goals.createdAt, goals.id);
}
export function goalIndex(rows: Goal[]) {
  const byId = new Map(rows.map((g) => [g.id, g]));
  const children = new Map<string, Goal[]>();
  for (const row of rows)
    if (row.parentId) {
      const list = children.get(row.parentId) ?? [];
      list.push(row);
      children.set(row.parentId, list);
    }
  return { byId, children };
}
export function tree(
  index: ReturnType<typeof goalIndex>,
  id: string,
  day = today(),
) {
  const candidate = index.byId.get(id);
  const root = required(
    candidate?.scope === "long_term" ? candidate : undefined,
  );
  const branch = [root];
  for (const item of branch)
    branch.push(...(index.children.get(item.id) ?? []));
  const steps = branch.slice(1);
  return {
    root,
    steps,
    done: steps.filter((g) => g.isCompleted).length,
    get fingerprint() {
      // A pending step can expire without a database write. Avoid invalidating
      // unrelated plans just because the calendar advanced.
      const hash = createHash("sha256").update(JSON.stringify(branch));
      for (const g of steps) {
        const outcome = dailyOutcome(g, day);
        if (outcome === "missed" || outcome === "planned")
          hash.update(outcome + g.id);
      }
      return hash.digest("hex");
    },
  };
}
export async function withReviews(
  user: string,
  rows: Goal[],
  conn: Tx | typeof db = db,
  rootsOnly = false,
) {
  const saved = await conn.execute<{
    goal_id: string;
    fingerprint: string;
    result: z.infer<typeof evaluation>;
  }>(sql`
 SELECT r.* FROM goal_reviews r JOIN goals g ON g.id=r.goal_id WHERE g.user_id=${user}`);
  const reviews = new Map(saved.rows.map((r) => [r.goal_id, r]));
  const index = goalIndex(rows);
  const selected = rootsOnly
    ? rows.filter((g) => g.scope === "long_term")
    : rows;
  return selected.map((g) => {
    if (g.scope !== "long_term") return { ...g, review: null };
    const t = tree(index, g.id),
      entry = reviews.get(g.id);
    const months = (index.children.get(g.id) ?? []).filter(
      (child) => child.scope === "monthly",
    );
    return {
      ...g,
      milestones: {
        total: months.length,
        percent: months.length
          ? Math.round(
              months.reduce((sum, m) => sum + m.completionPercent, 0) /
                months.length,
            )
          : 0,
        completed: months.filter((child) => child.isCompleted).length,
      },
      steps: { done: t.done, total: t.steps.length },
      review:
        entry && entry.fingerprint === t.fingerprint ? entry.result : null,
    };
  });
}
// Count progress in PostgreSQL. Only plans with a saved review need their full
// branch in Node to verify that the evidence still matches the fingerprint.
export async function longTermGoals(user: string) {
  const plans = await db
    .select({
      ...getTableColumns(goals),
      milestones: sql<{
        completed: number;
        percent: number;
        total: number;
      }>`json_build_object('completed',coalesce(stats.months_done,0),'total',coalesce(stats.months,0),'percent',coalesce(stats.percent,0))`,
      reviewed: sql<boolean>`EXISTS (SELECT FROM goal_reviews r WHERE r.goal_id=${goals.id})`,
      steps: sql<{
        done: number;
        total: number;
      }>`json_build_object('done',coalesce(stats.done,0),'total',coalesce(stats.total,0))`,
    })
    .from(goals)
    .leftJoin(
      sql`(
    WITH RECURSIVE steps(root, id, done, milestone, progress) AS (
      SELECT plan.id, child.id, child.is_completed, child.scope='monthly', child.completion_percent FROM goals plan
      JOIN goals child ON child.parent_id=plan.id AND child.user_id=plan.user_id
      WHERE plan.user_id=${user} AND plan.scope='long_term'
      UNION ALL
      SELECT steps.root, child.id, child.is_completed, false, child.completion_percent FROM steps
      JOIN goals child ON child.parent_id=steps.id WHERE child.user_id=${user}
    )
    SELECT root, count(*) AS total, count(*) FILTER (WHERE done) AS done,
      round(avg(progress) FILTER (WHERE milestone)) AS percent,
      count(*) FILTER (WHERE milestone) AS months, count(*) FILTER (WHERE milestone AND done) AS months_done
    FROM steps GROUP BY root
  ) stats`,
      sql`stats.root=${goals.id}`,
    )
    .where(and(eq(goals.userId, user), eq(goals.scope, "long_term")))
    .orderBy(goals.sortOrder, goals.priority, goals.createdAt, goals.id);
  const ids = plans.filter((p) => p.reviewed).map((p) => p.id);
  const checked = ids.length
    ? await withReviews(user, await loadGoals(user, db, ids), db, true)
    : [];
  const byId = new Map(checked.map((plan) => [plan.id, plan]));
  return plans.map(
    ({ reviewed, ...plan }) => byId.get(plan.id) ?? { ...plan, review: null },
  );
}
export async function reviewGoal(user: string, id: string) {
  const day = today();
  const t = tree(goalIndex(await loadGoals(user, db, id)), id, day);
  const fingerprint = t.fingerprint;
  const evidence = (g: Goal) => ({
    title: g.title,
    note: g.note,
    period: g.periodKey,
    scope: g.scope,
    done: g.isCompleted,
    outcome: dailyOutcome(g, day),
    completionPercent: g.completionPercent,
    incompleteReason: g.incompleteReason,
    completed: g.completedAt,
  });
  const titles = new Map(t.steps.map((g) => [g.id, g.title]));
  return analyze(
    user,
    {
      async read(tx) {
        const saved = await tx.execute<{ result: unknown }>(sql`
        SELECT result FROM goal_reviews WHERE goal_id=${t.root.id} AND fingerprint=${fingerprint}`);
        return saved.rows[0]?.result;
      },
      async write(tx, result) {
        const current = tree(goalIndex(await loadGoals(user, tx, id)), id);
        if (current.fingerprint !== fingerprint)
          throw new ApiError(
            409,
            "GOAL_CHANGED",
            "Tiến độ đã thay đổi. Hãy đánh giá lại.",
          );
        await tx.execute(sql`INSERT INTO goal_reviews(goal_id,fingerprint,result) VALUES (${id},${fingerprint},${JSON.stringify(result)}::jsonb)
        ON CONFLICT(goal_id) DO UPDATE SET fingerprint=excluded.fingerprint,result=excluded.result`);
      },
    },
    async () => {
      const result = await ask(
        coaching +
          ' Đánh giá mục tiêu dài hạn theo kết quả từng bước ngày, tháng và lý do chưa đạt. Chỉ cho ready=true khi có ít nhất một bước đạt 100% và bằng chứng liên quan đủ để kết luận đạt mục tiêu lớn. Nếu đã đạt, chỉ cách kiểm chứng hoặc duy trì. JSON {"progress":số nguyên 0-100,"ready":boolean,"reason":"điểm nghẽn hoặc bằng chứng quyết định","nextStep":"thử thách cụ thể"}.',
        {
          today: day,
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
        if (result.ready) {
          result.reason =
            "Chưa có bước nào đạt 100%. Bạn cần một kết quả cụ thể để chứng minh đã đạt mục tiêu lớn.";
          result.nextStep =
            "Chọn một bước nhỏ có thể làm trong 15 phút hôm nay và ghi lại kết quả ngay khi làm xong.";
        }
        result.ready = false;
        if (!t.steps.some((g) => g.completionPercent > 0)) result.progress = 0;
        else result.progress = Math.min(99, result.progress);
      }
      return result;
    },
  );
}
