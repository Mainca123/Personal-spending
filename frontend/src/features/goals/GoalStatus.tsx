import { Check, Circle, LockKeyhole } from "lucide-react";
import { type Goal, useToggle } from "./data";

export function GoalStatus({
  goal,
  compact = false,
}: {
  goal: Goal;
  compact?: boolean;
}) {
  const toggle = useToggle(goal);
  const locked =
    goal.scope === "long_term" && !goal.isCompleted && !goal.review?.ready;
  const Icon = goal.isCompleted ? Check : locked ? LockKeyhole : Circle;
  if (compact && goal.scope !== "long_term") {
    return (
      <div className="min-w-0 flex-1">
        <button
          type="button"
          aria-pressed={goal.isCompleted}
          aria-label={"Đổi trạng thái " + goal.title}
          onClick={() => toggle.mutate(!goal.isCompleted)}
          className="flex min-h-11 w-full items-center gap-2 text-left"
        >
          <Icon size={22} className="shrink-0 text-teal-700" />
          <span className="min-w-0">
            <strong
              className={goal.isCompleted ? "text-slate-500 line-through" : ""}
            >
              {goal.title}
            </strong>
            <small className="block text-slate-600">
              {goal.isCompleted
                ? "Đã hoàn thành"
                : "Ưu tiên " + ["", "cao", "trung bình", "thấp"][goal.priority]}
            </small>
          </span>
        </button>
        {toggle.isError && <p role="alert">{toggle.error.message}</p>}
      </div>
    );
  }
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
  const done = rows.filter((g) => g.isCompleted).length;
  const percent = rows.length ? Math.round((done * 100) / rows.length) : 0;
  return (
    <div className="space-y-1 text-sm text-slate-600">
      <p>
        Hoàn thành {done}/{rows.length} mục tiêu · {percent}%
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
