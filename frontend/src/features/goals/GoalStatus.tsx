import { Check, Circle, LockKeyhole } from "lucide-react";
import { type Goal, useToggle } from "./data";

export function GoalStatus({ goal }: { goal: Goal }) {
  const toggle = useToggle(goal);
  const locked =
    goal.scope === "long_term" && !goal.isCompleted && !goal.review?.ready;
  const Icon = goal.isCompleted ? Check : locked ? LockKeyhole : Circle;
  return (
    <div>
      <button
        type="button"
        aria-pressed={goal.isCompleted}
        disabled={locked || (goal.scope === "long_term" && toggle.isPending)}
        aria-label={"Đổi trạng thái " + goal.title}
        className={
          "inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm " +
          (goal.isCompleted
            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
            : "border-slate-300 text-slate-600")
        }
        onClick={() => toggle.mutate(!goal.isCompleted)}
      >
        <Icon size={16} />
        {goal.isCompleted
          ? "Đã hoàn thành"
          : goal.scope === "long_term"
            ? "Hoàn thành"
            : "Chưa hoàn thành"}
      </button>
      {toggle.isError && <p role="alert">{toggle.error.message}</p>}
    </div>
  );
}

export function GoalProgress({ rows }: { rows: Goal[] }) {
  return (
    <GoalCounts
      total={rows.length}
      completed={rows.filter((g) => g.isCompleted).length}
    />
  );
}

export function GoalCounts({
  total,
  completed,
}: {
  total: number;
  completed: number;
}) {
  const percent = total ? Math.round((completed * 100) / total) : 0;
  return (
    <div className="space-y-1 text-sm text-slate-600">
      <p>
        Hoàn thành {completed}/{total} mục tiêu · {percent}%
      </p>
      <progress
        aria-label="Tiến độ mục tiêu"
        className="block h-2 w-full accent-teal-600"
        max={100}
        value={percent}
      />
    </div>
  );
}
