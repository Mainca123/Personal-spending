import { Link } from "react-router-dom";
import { useGoalDay } from "../../../lib/data";
import { GoalProgress, GoalStatus } from "../../goals/GoalStatus";
import { useGoals } from "../../goals/data";
import { isClosed } from "../../goals/outcome";

export function TodayGoalsWidget() {
  const goals = useGoals("daily", useGoalDay());
  const top = [...(goals.data ?? [])]
    .sort(
      (a, b) =>
        Number(isClosed(a)) - Number(isClosed(b)) || a.priority - b.priority,
    )
    .slice(0, 4);
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="text-lg font-semibold">Mục tiêu hôm nay</h2>
      {goals.isPending ? (
        <p>Đang tải mục tiêu…</p>
      ) : goals.isError ? (
        <button onClick={() => goals.refetch()}>Chưa tải được · Thử lại</button>
      ) : (
        <>
          <GoalProgress rows={goals.data ?? []} />
          <ul className="divide-y divide-slate-100">
            {top.map((goal) => (
              <li
                key={goal.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span
                  className={
                    "min-w-0 break-words " +
                    (goal.isCompleted ? "text-slate-500 line-through" : "")
                  }
                >
                  {goal.title}
                </span>
                <GoalStatus goal={goal} />
              </li>
            ))}
          </ul>
          {!top.length && (
            <p className="text-sm text-slate-600">Hôm nay chưa có mục tiêu.</p>
          )}
        </>
      )}
      <Link
        className="inline-flex min-h-11 items-center font-medium text-teal-700"
        to="/goals"
      >
        Xem tất cả →
      </Link>
    </section>
  );
}
