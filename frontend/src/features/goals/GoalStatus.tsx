import { Check, Circle, LockKeyhole, Pencil } from "lucide-react";
import { useState } from "react";
import { type Goal, useToggle, averageProgress } from "./data";
import { AdaptiveDialog, Button, ErrorText } from "../../components/ui";
import { goalLocked, goalPercent, grade, goalResult } from "./outcome";

export function ResultLabel({ goal }: { goal: Goal }) {
  const result = goalResult(goal);
  if (!result) return null;
  return (
    <span
      className={
        "block text-sm font-semibold " +
        (result.percent === 0
          ? "text-rose-700"
          : result.percent < 50
            ? "text-amber-800"
            : "text-emerald-800")
      }
    >
      {result.label}
      {result.missed && (
        <span className="block text-xs font-normal text-slate-600">
          Bỏ lỡ đánh giá
        </span>
      )}
    </span>
  );
}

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
  const inRange =
    input !== "" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= (gated ? 99 : 100);
  const valid = inRange && (value === 100 || !!reason.trim());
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
          <strong
            aria-live="polite"
            className={value === 0 ? "text-rose-700" : "text-teal-800"}
          >
            {inRange
              ? grade(value)
              : "Nhập từ 0 đến " + (gated ? 99 : 100) + "%"}
          </strong>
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
  const archived = goalLocked(goal.periodKey);
  const result = goalResult(goal);
  const locked =
    goal.scope === "long_term" && !goal.isCompleted && !goal.review?.ready;
  const Icon = goal.isCompleted
    ? Check
    : locked
      ? LockKeyhole
      : result
        ? Pencil
        : Circle;
  return (
    <div className="min-w-0">
      {result && <ResultLabel goal={goal} />}
      {archived && !result && (
        <small>
          {goal.scope === "daily" ? "Chưa đến ngày" : "Chưa hoàn thành"}
        </small>
      )}
      {!archived && (
        <button
          type="button"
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
          {result && !locked ? "Sửa tiến độ" : "Hoàn thành"}
        </button>
      )}
      {locked && (
        <button
          className="block min-h-11 text-sm text-teal-800"
          onClick={() => setOpen(true)}
        >
          Cập nhật tiến độ
        </button>
      )}
      {open && !archived && (
        <ProgressEditor goal={goal} close={() => setOpen(false)} />
      )}
    </div>
  );
}

export function GoalProgress({ rows }: { rows: Goal[] }) {
  return (
    <GoalCounts
      total={rows.length}
      percent={averageProgress(rows)}
      completed={rows.filter((g) => g.isCompleted).length}
      rated={rows.filter((g) => !!goalResult(g)).length}
    />
  );
}

export function GoalCounts({
  total,
  completed,
  rated,
  missed = 0,
  percent = total ? Math.round((completed * 100) / total) : 0,
}: {
  total: number;
  completed: number;
  rated?: number;
  missed?: number;
  percent?: number;
}) {
  return (
    <div className="space-y-1 text-sm text-slate-600">
      <p>
        {rated === undefined
          ? "Hoàn thành " +
            completed +
            "/" +
            total +
            " mục tiêu · " +
            percent +
            "%"
          : "Đã chấm " +
            rated +
            "/" +
            total +
            (missed ? " · Bỏ lỡ " + missed : "") +
            " · TB " +
            percent +
            "%"}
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
