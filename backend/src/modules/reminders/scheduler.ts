import { pool } from "../../config/db.js";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api.js";
import { analyze, reportCache } from "../advice/analysis.js";
import { aiAvailable, ask, comment } from "../advice/ai.js";
import { spending } from "../advice/index.js";
import {
  goalIndex,
  loadGoals,
  tree,
  dailyOutcome,
  coaching,
} from "../advice/goals.js";
import { deliver, mailAvailable } from "./index.js";
import { randomUUID } from "node:crypto";
import { z } from "zod";

export function analysisDue(day: string, frequency: string) {
  const date = new Date(day + "T00:00:00Z");
  if (frequency === "weekly") return date.getUTCDay() === 0;
  if (frequency === "monthly")
    return new Date(date.getTime() + 86400000).getUTCDate() === 1;
  return frequency === "daily";
}
async function openItems(user: string, day: string) {
  const {
    rows: [row],
  } = await pool.query(
    `SELECT
 (SELECT count(*)::int FROM goals WHERE user_id=$1 AND scope='daily' AND period_key=$2 AND NOT is_completed AND incomplete_reason IS NULL) goals,
 (SELECT count(*)::int FROM transactions WHERE user_id=$1 AND status='pending' AND (created_at AT TIME ZONE $3)::date=$2::text::date) payments,
 EXISTS(SELECT FROM daily_reflections WHERE user_id=$1 AND log_date=$2::text::date AND type='good') good,
 EXISTS(SELECT FROM daily_reflections WHERE user_id=$1 AND log_date=$2::text::date AND type='bad') bad`,
    [user, day, env.APP_TIMEZONE],
  );
  return [
    row.goals &&
      row.goals +
        " mục tiêu chưa chấm. Chốt kết quả trước 0 giờ, nếu bỏ lỡ sẽ tính 0% (Không đạt) và khóa chỉnh sửa.\n" +
        env.FRONTEND_URL[0] +
        "/goals",
    row.payments && row.payments + " giao dịch chờ xác nhận",
    !row.good && "Ghi một việc tốt",
    !row.bad && "Ghi một điều cần cải thiện",
  ].filter(Boolean) as string[];
}
async function digest(user: string, day: string) {
  const period = day.slice(0, 7);
  const [finance, all] = await Promise.all([
    spending(user, period),
    loadGoals(user),
  ]);
  const index = goalIndex(all);
  const goals = all
    .filter(
      (g) =>
        g.scope === "long_term" ||
        (g.periodKey?.startsWith(period) && g.periodKey <= day),
    )
    .sort((a, b) => (b.periodKey ?? day).localeCompare(a.periodKey ?? day))
    .slice(0, 80)
    .map((g) => {
      const branch = g.scope === "long_term" ? tree(index, g.id) : null;
      return {
        title: g.title,
        period: g.periodKey,
        scope: g.scope,
        done: g.isCompleted,
        outcome: dailyOutcome(g, day),
        completionPercent: g.completionPercent,
        parent: g.parentId ? index.byId.get(g.parentId)?.title : undefined,
        ...(branch && {
          steps: branch.steps.length,
          completedSteps: branch.done,
        }),
      };
    });
  const facts = { spending: finance.summary, goals };
  const report = await analyze(user, reportCache(user, "digest", facts), () =>
    ask(
      coaching +
        ' Viết email tiếng Việt. Với chi tiêu, chọn đúng một hành động theo số liệu VND và hạn mức. Với mục tiêu, ưu tiên một việc hôm nay chưa chấm hoặc bước cản mục tiêu lớn. Nếu thiếu dữ liệu, nêu việc cần bổ sung. JSON {"expenses":"...","goals":"..."}',
      { ...facts, today: day },
      z.strictObject({ expenses: comment, goals: comment }),
    ),
  );
  if (report.unchanged)
    return "\n\nThông tin chi tiêu và mục tiêu chưa thay đổi. Không trừ lượt AI.";
  return (
    "\n\nGợi ý AI về chi tiêu\n" +
    report.expenses +
    "\n\nTiến độ mục tiêu\n" +
    report.goals
  );
}
type Job = {
  user_id: string;
  email: string;
  frequency: string;
  day: string;
  delivery_key: string;
  delivery_body: string | null;
};
// Only log the stage and a stable code. Database errors can include the mail payload.
function failureCode(error: unknown) {
  if (error instanceof ApiError) return error.code;
  if (
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string" &&
    /^[A-Z0-9_]{5,32}$/.test(error.code)
  )
    return error.code;
  return "UNKNOWN";
}
async function processJob(job: Job) {
  const { user_id: user, day, delivery_key: key } = job;
  const finish = () =>
    pool.query(
      `UPDATE reminder_settings SET last_day=$2,next_attempt=NULL,delivery_key=NULL,delivery_body=NULL WHERE user_id=$1 AND delivery_key=$3`,
      [user, day, key],
    );
  const items = await openItems(user, day);
  if (!items.length) return finish();
  let text = job.delivery_body;
  if (!text) {
    let advice = "";
    if (analysisDue(day, job.frequency) && aiAvailable()) {
      try {
        advice = await digest(user, day);
      } catch (error) {
        if (error instanceof ApiError && error.code === "AI_DAILY_LIMIT")
          advice = "\n\n" + error.message;
        else console.warn("Reminder AI unavailable", failureCode(error));
      }
    }
    const remaining = await openItems(user, day);
    if (!remaining.length) return finish();
    text =
      "Việc còn lại ngày " +
      day.split("-").reverse().join("/") +
      "\n" +
      remaining.map((s) => "• " + s).join("\n") +
      advice +
      "\n\nMở Gọn để cập nhật hoặc tắt nhắc nhở trong Cài đặt.\n" +
      env.FRONTEND_URL[0] +
      "/settings";
  }
  // Recheck consent after AI latency. Persist the exact payload for idempotent retries.
  const ready = await pool.query(
    `UPDATE reminder_settings r SET delivery_body=$3 FROM users u
 WHERE r.user_id=$1 AND r.delivery_key=$2 AND r.enabled AND u.id=r.user_id AND NOT u.is_locked
 AND r.verified_address=u.email AND u.email=$4 AND (now() AT TIME ZONE $5)::date=$6`,
    [user, key, text, job.email, env.APP_TIMEZONE, day],
  );
  if (!ready.rowCount) return;
  await deliver(job.email, "Gọn · Việc còn lại hôm nay", text, key);
  await finish();
}
export async function runReminders() {
  if (!mailAvailable()) return;
  // Lease one job per worker. A crashed worker can be retried after five minutes.
  async function worker() {
    for (let n = 0; n < 15; n++) {
      // The TiDB PostgreSQL endpoint rejects date + time and timestamp::time.
      // Compare zero-padded local minutes. A save in the scheduled minute is
      // eligible, but a new schedule saved after that minute starts tomorrow.
      const { rows } = await pool.query<Job>(
        `WITH local_clock AS (SELECT now() AT TIME ZONE $1 AS t),
 due AS (SELECT r.user_id,u.email,c.t,r.delivery_key,r.delivery_body FROM reminder_settings r JOIN users u ON u.id=r.user_id CROSS JOIN local_clock c
 WHERE enabled AND NOT u.is_locked AND u.role='user' AND u.email=r.verified_address
 AND (last_day IS NULL OR last_day<c.t::date)
 AND to_char(r.send_time,'HH24:MI') <= to_char(c.t,'HH24:MI')
 AND to_char(r.changed_at AT TIME ZONE $1,'YYYY-MM-DD HH24:MI')
     <= (to_char(c.t,'YYYY-MM-DD') || ' ' || to_char(r.send_time,'HH24:MI'))
 AND (next_attempt IS NULL OR next_attempt<=now())
 ORDER BY send_time LIMIT 1 FOR UPDATE OF r SKIP LOCKED)
 UPDATE reminder_settings r SET next_attempt=now()+interval '5 minutes',
 delivery_key=CASE WHEN due.delivery_key LIKE to_char(due.t,'YYYY-MM-DD')||'-%' THEN due.delivery_key ELSE to_char(due.t,'YYYY-MM-DD')||'-'||$2 END,
 delivery_body=CASE WHEN due.delivery_key LIKE to_char(due.t,'YYYY-MM-DD')||'-%' THEN due.delivery_body ELSE NULL END
 FROM due WHERE r.user_id=due.user_id RETURNING r.user_id,due.email,r.frequency,to_char(due.t,'YYYY-MM-DD') AS day,r.delivery_key,r.delivery_body`,
        [env.APP_TIMEZONE, randomUUID()],
      );
      if (!rows.length) break;
      try {
        await processJob(rows[0]);
      } catch (error) {
        console.warn("Reminder failed, retry scheduled", failureCode(error));
      }
    }
  }
  await Promise.all([worker(), worker()]);
}
export function startReminders() {
  let active: Promise<void> | undefined;
  let lastFailure: string | undefined;
  function tick() {
    if (!active)
      active = runReminders()
        .then(() => {
          if (lastFailure) console.info("Reminder scheduler recovered");
          lastFailure = undefined;
        })
        .catch((error) => {
          const code = failureCode(error);
          if (code !== lastFailure)
            console.warn("Reminder scheduler unavailable", code);
          lastFailure = code;
        })
        .finally(() => {
          active = undefined;
        });
  }
  const timer = setInterval(tick, 30000);
  timer.unref();
  tick();
  return async () => {
    clearInterval(timer);
    await active;
  };
}
