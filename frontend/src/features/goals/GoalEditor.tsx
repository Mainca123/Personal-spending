import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { apiClient } from "../../lib/api";
import { upsertById, useWrite } from "../../lib/data";
import { goalsKey, type Goal, type Scope } from "./data";

export function GoalEditor({
  goal,
  scope,
  period,
  parents,
  onClose,
}: {
  goal?: Goal;
  scope: Scope;
  period?: string;
  parents: Goal[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(goal?.title ?? "");
  const [note, setNote] = useState(goal?.note ?? "");
  const [priority, setPriority] = useState(goal?.priority ?? 2);
  const [parentId, setParent] = useState(goal?.parentId ?? "");
  const client = useQueryClient();
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const save = useWrite(
    () => {
      const fields = {
        title: title.trim(),
        note: note.trim(),
        priority,
        ...(scope !== "long_term" && { parentId: parentId || null }),
      };
      return goal
        ? apiClient.patch<Goal>("/goals/" + goal.id, fields)
        : apiClient.post<Goal>("/goals", {
            ...fields,
            scope,
            periodKey: period,
          });
    },
    onClose,
    ["goals"],
    (saved) => {
      if (!saved?.id) return;
      client.setQueryData<Goal[]>(goalsKey(scope, period), (rows = []) =>
        upsertById(rows, saved),
      );
      if (period) {
        client.setQueriesData<Goal[]>({ queryKey: goalsKey(scope), exact: true }, (rows) =>
          rows && upsertById(rows, saved),
        );
      }
    },
  );
  const field =
    "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2";
  return (
    <dialog
      ref={dialog}
      aria-label={goal ? "Sửa mục tiêu" : "Thêm mục tiêu"}
      onCancel={(e) => {
        e.preventDefault();
        if (!save.isPending) onClose();
      }}
      className="fixed inset-x-0 top-auto bottom-0 mx-auto max-h-[90dvh] w-full max-w-md overflow-auto rounded-t-2xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/40 md:inset-y-0 md:my-auto md:rounded-2xl"
    >
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim() && !save.isPending) save.mutate();
        }}
      >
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
        <label>
          Tiêu đề
          <input
            className={field}
            autoFocus
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Ghi chú
          <textarea
            className={field}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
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
        {scope !== "long_term" && (
          <label>
            {scope === "daily" ? "Mục tiêu tháng" : "Mục tiêu dài hạn"}
            <select
              className={field}
              value={parentId}
              onChange={(e) => setParent(e.target.value)}
            >
              <option value="">Không gắn mục tiêu cha</option>
              {parents.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
        )}
        {save.isError && (
          <p role="alert">
            Chưa lưu được mục tiêu. Hãy kiểm tra kết nối và thử lại.
          </p>
        )}
        <button
          className="min-h-11 rounded-lg bg-teal-700 text-white disabled:opacity-50"
          disabled={save.isPending || !title.trim()}
        >
          {save.isPending ? "Đang lưu…" : "Lưu mục tiêu"}
        </button>
      </form>
    </dialog>
  );
}
