import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FocusScreen } from "../../components/MobileFocus";
import { dateKey } from "./period";
import { firstOpenMonth } from "../../lib/format";
import { canPlan, canReceiveChildren, goalLocked } from "./outcome";
import { X } from "lucide-react";
import { apiClient } from "../../lib/api";
import { upsertById, useWrite } from "../../lib/data";
import { goalTreeKey, goalsKey, useGoals, type Goal, type Scope } from "./data";

export function GoalEditor({
  goal,
  scope: initialScope,
  period: initialPeriod,
  mobile,
  onClose,
}: {
  goal?: Goal;
  mobile?: {
    parent?: Goal;
    onSaved: (saved: Goal) => void;
    onDelete?: () => void;
    deleting?: boolean;
    deleteError?: Error | null;
  };
  scope: Scope;
  period?: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(goal?.title ?? "");
  const [note, setNote] = useState(goal?.note ?? "");
  const [priority, setPriority] = useState(goal?.priority ?? 2);
  const [scope, setScope] = useState(initialScope);
  const [when, setWhen] = useState(initialPeriod ?? dateKey());
  const period = scope === "long_term" ? undefined : when;
  const [parentId, setParent] = useState(
    goal?.parentId ?? mobile?.parent?.id ?? "",
  );
  const parents = useGoals(
    scope === "daily" ? "monthly" : "long_term",
    scope === "daily" ? when.slice(0, 7) : undefined,
    scope !== "long_term" && !mobile?.parent,
  );
  const choices = (
    mobile?.parent ? [mobile.parent] : (parents.data ?? [])
  ).filter(canReceiveChildren);
  const unavailable = !!parentId && !choices.some((p) => p.id === parentId);
  const keepParent = parentId === goal?.parentId;
  const lockedMonth =
    mobile?.parent?.scope === "monthly" ? mobile.parent.periodKey : null;
  const client = useQueryClient();
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, []);
  const save = useWrite(
    () => {
      const fields = {
        title: title.trim(),
        note: note.trim(),
        priority,
        ...(scope !== "long_term" &&
          !keepParent && { parentId: parentId || null }),
      };
      return goal
        ? apiClient.patch<Goal>("/goals/" + goal.id, fields)
        : apiClient.post<Goal>("/goals", {
            ...fields,
            scope,
            periodKey: period,
          });
    },
    mobile ? undefined : onClose,
    ["goals"],
    (saved) => {
      if (!saved?.id) return;
      client.setQueriesData<Goal[]>({ queryKey: goalTreeKey }, (rows) =>
        rows?.map((row) => (row.id === saved.id ? saved : row)),
      );
      mobile?.onSaved(saved);
      client.setQueryData<Goal[]>(
        goalsKey(scope, period),
        (rows) => rows && upsertById(rows, saved),
      );
      if (period) {
        client.setQueriesData<Goal[]>(
          { queryKey: goalsKey(scope), exact: true },
          (rows) => rows && upsertById(rows, saved),
        );
      }
    },
  );
  const field =
    "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2";
  const busy = save.isPending || mobile?.deleting;
  const writable =
    (goal ? !goalLocked(period) : canPlan(period)) &&
    (!unavailable || keepParent);
  const wrap = (body: React.ReactNode) =>
    mobile ? (
      <FocusScreen
        close={onClose}
        busy={busy}
        title={goal ? "Sửa mục tiêu" : "Thêm mục tiêu"}
      >
        {body}
      </FocusScreen>
    ) : (
      <dialog
        ref={dialog}
        aria-label={goal ? "Sửa mục tiêu" : "Thêm mục tiêu"}
        onCancel={(e) => {
          e.preventDefault();
          if (!save.isPending) onClose();
        }}
        className="fixed inset-x-0 top-auto bottom-0 mx-auto max-h-[90dvh] w-full max-w-md overflow-auto rounded-t-2xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/40 md:inset-y-0 md:my-auto md:rounded-2xl"
      >
        {body}
      </dialog>
    );
  return wrap(
    <form
      className={mobile ? "focus-form" : "grid gap-3"}
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim() && !busy && writable) save.mutate();
      }}
    >
      {mobile ? (
        !goal &&
        !mobile.parent && (
          <div className="focus-field">
            <b>Loại mục tiêu</b>
            <div className="focus-tabs">
              {(["daily", "monthly", "long_term"] as const).map((value, i) => (
                <button
                  type="button"
                  key={value}
                  disabled={busy}
                  aria-pressed={scope === value}
                  onClick={() => {
                    if (scope === value) return;
                    setScope(value);
                    setParent("");
                    setWhen(
                      value === "monthly"
                        ? when.slice(0, 7)
                        : when.length === 10
                          ? when
                          : when <= dateKey().slice(0, 7)
                            ? dateKey()
                            : when + "-01",
                    );
                  }}
                >
                  {["Theo ngày", "Theo tháng", "Dài hạn"][i]}
                </button>
              ))}
            </div>
          </div>
        )
      ) : (
        <header className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">
            {goal ? "Sửa mục tiêu" : "Thêm mục tiêu"}
          </h2>
          <button
            className="grid size-11 place-items-center"
            type="button"
            aria-label="Đóng"
            disabled={save.isPending}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
      )}
      <label>
        {mobile ? "Tên mục tiêu" : "Tiêu đề"}
        <input
          className={field}
          autoFocus={!mobile}
          placeholder={
            mobile
              ? scope === "daily"
                ? "Ví dụ: Chạy 20 phút"
                : scope === "monthly"
                  ? "Ví dụ: Chạy đủ 50 km"
                  : "Ví dụ: Hoàn thành bán marathon"
              : undefined
          }
          required
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      {mobile && !goal && scope !== "long_term" && (
        <label>
          {scope === "monthly" ? "Tháng thực hiện" : "Ngày thực hiện"}
          <input
            type={scope === "monthly" ? "month" : "date"}
            value={when}
            required
            min={
              scope === "monthly"
                ? firstOpenMonth()
                : lockedMonth && lockedMonth > dateKey().slice(0, 7)
                  ? lockedMonth + "-01"
                  : dateKey()
            }
            max={
              lockedMonth
                ? new Date(
                    Date.UTC(
                      Number(lockedMonth.slice(0, 4)),
                      Number(lockedMonth.slice(5, 7)),
                      0,
                    ),
                  )
                    .toISOString()
                    .slice(0, 10)
                : undefined
            }
            onChange={(e) => {
              const next = e.target.value;
              if (!next || !e.target.validity.valid) return;
              if (scope === "daily" && next.slice(0, 7) !== when.slice(0, 7))
                setParent("");
              setWhen(next);
            }}
          />
        </label>
      )}
      {scope !== "long_term" && (
        <label>
          {mobile
            ? "Thuộc mục tiêu " + (scope === "daily" ? "tháng" : "dài hạn")
            : scope === "daily"
              ? "Mục tiêu tháng"
              : "Mục tiêu dài hạn"}
          <select
            className={field}
            value={parentId}
            disabled={!!mobile?.parent || parents.isFetching}
            onChange={(e) => setParent(e.target.value)}
          >
            <option value="">
              {!mobile?.parent && parents.isFetching
                ? "Đang tải…"
                : "Không gắn mục tiêu cha"}
            </option>
            {unavailable && (
              <option value={parentId} disabled hidden>
                {keepParent ? "Giữ liên kết hiện tại" : "Chọn lại mục tiêu cha"}
              </option>
            )}
            {choices.map((p) => (
              <option value={p.id} key={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          {!mobile?.parent && parents.isError && (
            <button type="button" onClick={() => parents.refetch()}>
              Thử tải lại mục tiêu cha
            </button>
          )}
        </label>
      )}
      <label>
        Mức ưu tiên
        <select
          className={field}
          value={priority}
          onChange={(e) => setPriority(Number(e.target.value))}
        >
          <option value={1}>Cao</option>
          <option value={2}>Trung bình</option>
          <option value={3}>Thấp</option>
        </select>
      </label>
      <label>
        {mobile ? "Ghi chú (tùy chọn)" : "Ghi chú"}
        <textarea
          className={field}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {save.isError && <p role="alert">{save.error.message}</p>}
      <button
        className={
          mobile
            ? "btn primary focus-submit"
            : "min-h-11 rounded-lg bg-teal-700 text-white disabled:opacity-50"
        }
        disabled={busy || !title.trim() || !writable}
      >
        {save.isPending ? "Đang lưu…" : "Lưu mục tiêu"}
      </button>
      {mobile?.onDelete && writable && (
        <button
          type="button"
          className="btn danger"
          disabled={busy}
          onClick={mobile.onDelete}
        >
          Xóa mục tiêu
        </button>
      )}
      {mobile?.deleteError && <p role="alert">{mobile.deleteError.message}</p>}
    </form>,
  );
}
