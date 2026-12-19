import { Check, Circle, LockKeyhole } from "lucide-react";
import { useState } from "react";
import { type Goal, useToggle, goalPercent, averageProgress } from "./data";
import { AdaptiveDialog, Button, ErrorText } from "../../components/ui";
import { periodLocked } from "../../lib/format";

export function ProgressEditor({
  goal,
  close,
  saved,
}: {
  goal: Goal;
  close: () => void;
  saved?: () => void;
}) {
  const change = useToggle(goal);
  const gated =
    goal.scope === "long_term" && !goal.isCompleted && !goal.review?.ready;
  const [input, setInput] = useState(() =>
    String(goal.incompleteReason || gated ? goalPercent(goal) : 100),
  );
  const [reason, setReason] = useState(goal.incompleteReason ?? "");
  const value = Number(input);
  const valid =
    input !== "" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 100 &&
    (value === 100 ? !gated : !!reason.trim());
  return (
    <AdaptiveDialog
      title="Cập nhật tiến độ"
      onClose={() => {
        if (!change.isPending) close();
      }}
    >
      <form
        className="goal-completion"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid || change.isPending) return;
          change.mutate(
            {
              completionPercent: value,
              incompleteReason: value === 100 ? null : reason.trim(),
            },
            {
              onSuccess: () => {
                close();
                saved?.();
              },
            },
          );
        }}
      >
        <strong className="break-words">{goal.title}</strong>
        <fieldset disabled={change.isPending}>
          <label>
            Mức hoàn thành (%)
            <input
              type="number"
              inputMode="numeric"
              required
              min={0}
              max={gated ? 99 : 100}
              step={1}
              value={input}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
          <div className="grid grid-cols-5 gap-1">
            {[0, 25, 50, 75, 100].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={input !== "" && value === n}
                disabled={gated && n === 100}
                onClick={() => setInput(String(n))}
              >
                {n}%
              </button>
            ))}
          </div>
          {gated && <small>Cần AI xác nhận đủ căn cứ để chọn 100%.</small>}
          {value < 100 && (
            <label>
              Lý do chưa đạt 100%
              <textarea
                rows={3}
                required
                maxLength={500}
                placeholder="Điều gì còn dang dở?"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
          )}
          <ErrorText error={change.error} />
          <Button type="submit" className="primary" disabled={!valid}>
            {change.isPending ? "Đang lưu…" : "Lưu tiến độ"}
          </Button>
        </fieldset>
      </form>
    </AdaptiveDialog>
  );
}

export function GoalStatus({ goal }: { goal: Goal }) {
  const [open, setOpen] = useState(false);
  const archived = periodLocked(goal.periodKey);
  const locked =
    goal.scope === "long_term" && !goal.isCompleted && !goal.review?.ready;
  const Icon = goal.isCompleted ? Check : locked ? LockKeyhole : Circle;
  return (
    <div className="min-w-0">
      {archived ? (
        <strong>{goalPercent(goal)}%</strong>
      ) : (
        <button
          type="button"
          aria-pressed={goal.isCompleted}
          disabled={locked}
          aria-label={"Đổi trạng thái " + goal.title}
          className={
            "inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm " +
            (goal.isCompleted
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-slate-300 text-slate-600")
          }
          onClick={() => setOpen(true)}
        >
          <Icon size={16} />
          {goal.isCompleted
            ? "Đã xong · 100%"
            : goal.scope === "long_term"
              ? "Hoàn thành"
              : goal.incompleteReason
                ? goalPercent(goal) + "% · Cập nhật"
                : "Hoàn thành"}
        </button>
      )}
      {locked && (
        <button
          className="block min-h-11 text-sm text-teal-800"
          onClick={() => setOpen(true)}
        >
          Cập nhật tiến độ
          {goal.incompleteReason ? " · " + goalPercent(goal) + "%" : ""}
        </button>
      )}
      {open && <ProgressEditor goal={goal} close={() => setOpen(false)} />}
    </div>
  );
}

export function GoalProgress({ rows }: { rows: Goal[] }) {
  return (
    <GoalCounts
      total={rows.length}
      percent={averageProgress(rows)}
      completed={rows.filter((g) => g.isCompleted).length}
    />
  );
}

export function GoalCounts({
  total,
  completed,
  percent = total ? Math.round((completed * 100) / total) : 0,
}: {
  total: number;
  completed: number;
  percent?: number;
}) {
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
