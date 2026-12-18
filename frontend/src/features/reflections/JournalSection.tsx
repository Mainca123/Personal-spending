import { useState } from "react";
import {
  useMutation,
  useIsMutating,
  useQueryClient,
} from "@tanstack/react-query";
import { Leaf, Pencil, Sprout, Trash2 } from "lucide-react";
import { apiClient } from "../../lib/api";
import { upsertById } from "../../lib/data";
import {
  historyKey,
  journalKey,
  type Item,
  type Journal,
  type Kind,
  type Stats,
} from "./data";
import "./journal.css";

type Change = {
  action: "add" | "edit" | "delete";
  id?: string;
  content: string;
  improvementPlan?: string;
};
interface Reward {
  item: Item;
  pointsEarned: number;
  streakBonus: number;
  stats: Stats;
}

export const limits = { good: 5, bad: 2 };
export function JournalSection({
  day,
  type,
  mobile,
}: {
  day: Journal;
  type: Kind;
  mobile?: { item?: Item; onSaved: (message: string) => void };
}) {
  const good = type === "good";
  const limit = limits[type];
  const rows = day[type];
  const [content, setContent] = useState(mobile?.item?.content ?? "");
  const [plan, setPlan] = useState(mobile?.item?.improvementPlan ?? "");
  const [editing, setEditing] = useState<Item | null>(mobile?.item ?? null);
  const [message, setMessage] = useState("");
  const client = useQueryClient();
  const key = journalKey(day.date);
  const mutationKey = ["write-reflection", day.date];
  const busy = useIsMutating({ mutationKey }) > 0;
  const full = rows.length >= limit;
  function reset() {
    setEditing(null);
    setContent("");
    setPlan("");
  }
  const save = useMutation({
    mutationKey,
    mutationFn: (change: Change) => {
      const body = {
        content: change.content,
        improvementPlan: change.improvementPlan,
      };
      if (change.action === "add")
        return apiClient.post<Reward>("/reflections", {
          logDate: day.date,
          type,
          ...body,
        });
      if (change.action === "edit")
        return apiClient.patch<Partial<Reward>>(
          "/reflections/" + change.id,
          body,
        );
      return apiClient.delete<Partial<Reward> | null>(
        "/reflections/" + change.id,
      );
    },
    onMutate: async (change) => {
      setMessage("");
      if (change.action !== "add") return;
      await client.cancelQueries({ queryKey: key });
      const temp = "pending-" + type;
      client.setQueryData<Journal>(
        key,
        (current) =>
          current && {
            ...current,
            [type]: [...current[type], { ...change, id: temp }],
          },
      );
      return temp;
    },
    onError: (error, _change, temp) => {
      if (temp)
        client.setQueryData<Journal>(
          key,
          (current) =>
            current && {
              ...current,
              [type]: current[type].filter((row) => row.id !== temp),
            },
        );
      // A rejected or interrupted write can leave the server ahead of this day.
      void client.invalidateQueries({ queryKey: key, refetchType: "active" });
      const failure = error as {
        status?: number;
        code?: string;
        message?: string;
        response?: { status?: number };
      };
      setMessage(
        failure.code === "IMPROVEMENT_PLAN_REQUIRED"
          ? failure.message || "Vui lòng nhập cách cải thiện cho điều chưa tốt."
          : failure.status === 422 ||
              failure.response?.status === 422 ||
              failure.code === "LIMIT_EXCEEDED"
            ? "Chưa lưu được. Hãy kiểm tra nội dung và giới hạn " +
              limit +
              " mục mỗi ngày."
            : "Chưa lưu được thay đổi. Vui lòng thử lại.",
      );
    },
    onSuccess: (reward, change, temp) => {
      void client.cancelQueries({ queryKey: key, fetchStatus: "fetching" });
      client.setQueryData<Journal>(key, (current) => {
        if (!current) return current;
        let rows = current[type].filter((row) => row.id !== temp);
        if (change.action === "delete") {
          rows = rows.filter((row) => row.id !== change.id);
        } else if (reward?.item) {
          rows = upsertById(rows, reward.item);
        } else if (change.action === "edit") {
          rows = rows.map((row) =>
            row.id === change.id
              ? {
                  ...row,
                  content: change.content,
                  improvementPlan: change.improvementPlan,
                }
              : row,
          );
        }
        const next = {
          ...current,
          [type]: rows,
          stats: reward?.stats ?? current.stats,
        };
        return {
          ...next,
          isGoodQualified: next.good.length > 0,
          isDayComplete: next.good.length > 0 && next.bad.length > 0,
        };
      });
      if (change.action === "add" && reward?.stats) {
        const success =
          "Đã ghi nhật ký" +
          (reward.pointsEarned ? " · +" + reward.pointsEarned + "đ" : "") +
          (reward.streakBonus
            ? " · Chúc mừng chuỗi " +
              reward.stats.currentStreak +
              " ngày! +" +
              reward.streakBonus +
              "đ"
            : "");
        if (mobile) mobile.onSaved(success);
        else setMessage(success);
      } else if (mobile)
        mobile.onSaved(
          change.action === "delete" ? "Đã xóa ghi chép." : "Đã lưu thay đổi.",
        );
      if (change.action !== "delete" || editing?.id === change.id) reset();
      // Streaks and points are shared by all days. Re-read other days when
      // opened, and reconcile this day too if a response omitted its stats.
      void client.invalidateQueries({
        queryKey: ["reflections", "day"],
        predicate: (query) => query.queryKey[2] !== day.date || !reward?.stats,
        refetchType: "active",
      });
    },
    onSettled: () => {
      void client.invalidateQueries({
        queryKey: historyKey(day.date.slice(0, 7)),
        refetchType: "active",
      });
    },
  });
  const locked = busy || (full && !editing);
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!locked && content.trim() && (good || plan.trim()))
      save.mutate({
        action: editing ? "edit" : "add",
        id: editing?.id,
        content: content.trim(),
        improvementPlan: good ? undefined : plan.trim(),
      });
  }
  const Icon = good ? Leaf : Sprout;
  if (mobile)
    return (
      <form className="focus-form" onSubmit={submit}>
        <div className={"focus-prompt" + (good ? "" : " improve")}>
          <Icon size={23} />
          <h2>
            {good
              ? "Bạn đã làm được điều gì tốt?"
              : "Có điều gì bạn muốn làm khác đi?"}
          </h2>
        </div>
        {full && !editing ? (
          <p>Đã ghi đủ {limit} mục cho phần này.</p>
        ) : (
          <>
            <label>
              {good ? "Việc tốt đã làm" : "Điều cần cải thiện"}
              <textarea
                maxLength={300}
                placeholder={
                  good
                    ? "Một việc nhỏ cũng đáng ghi lại…"
                    : "Ví dụ: Mình đã thức quá khuya."
                }
                required
                disabled={locked}
                value={content}
                onChange={(e) => setContent(e.target.value)}
              />
            </label>
            {!good && (
              <label>
                Cách cải thiện lần sau
                <textarea
                  maxLength={300}
                  placeholder="Ví dụ: Tắt điện thoại lúc 22 giờ."
                  required
                  disabled={locked}
                  value={plan}
                  onChange={(e) => setPlan(e.target.value)}
                />
              </label>
            )}
            {message && <p role="alert">{message}</p>}
            <button
              className="btn primary focus-submit"
              disabled={locked || !content.trim() || (!good && !plan.trim())}
            >
              {editing ? "Lưu thay đổi" : "Lưu nhật ký"}
            </button>
            {editing && (
              <button
                className="btn danger"
                type="button"
                disabled={busy}
                onClick={() => {
                  if (window.confirm("Xóa ghi chép “" + editing.content + "”?"))
                    save.mutate({
                      action: "delete",
                      id: editing.id,
                      content: "",
                    });
                }}
              >
                Xóa ghi chép
              </button>
            )}
          </>
        )}
      </form>
    );
  const heading = good ? "việc tốt" : "điều cần cải thiện";
  const field =
    "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 disabled:bg-slate-50";
  return (
    <section
      className={
        "min-w-0 space-y-3 rounded-2xl border bg-white p-4 " +
        (good ? "border-emerald-200" : "border-indigo-200")
      }
    >
      <h2
        className={
          "flex items-center gap-2 text-lg font-semibold " +
          (good ? "text-emerald-800" : "text-indigo-800")
        }
      >
        <Icon size={21} />
        {rows.length} / {limit} {heading}
      </h2>
      <p className="text-sm text-slate-600">
        {good
          ? "Tối thiểu 1/ngày để giữ chuỗi."
          : "Tối thiểu 1, tối đa 2/ngày để cải thiện bản thân mà vẫn giữ tâm lý tích cực."}
      </p>
      <ul className="divide-y divide-slate-100">
        {rows.map((row) => (
          <li
            className="flex items-center justify-between gap-2 py-2"
            key={row.id}
          >
            <div className="min-w-0 break-words">
              <p>{row.content}</p>
              {row.improvementPlan && (
                <p className="text-sm text-indigo-700">
                  Lần sau · {row.improvementPlan}
                </p>
              )}
            </div>
            <div className="flex shrink-0">
              <button
                className="grid size-11 place-items-center"
                disabled={busy}
                aria-label={"Sửa " + row.content}
                onClick={() => {
                  setEditing(row);
                  setContent(row.content);
                  setPlan(row.improvementPlan ?? "");
                  setMessage("");
                }}
              >
                <Pencil size={16} />
              </button>
              <button
                className="grid size-11 place-items-center"
                disabled={busy}
                aria-label={"Xóa " + row.content}
                onClick={() => {
                  if (window.confirm("Xóa ghi chép “" + row.content + "”?"))
                    save.mutate({ action: "delete", id: row.id, content: "" });
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      <form className="grid gap-2" onSubmit={submit}>
        <label>
          {good ? "Việc tốt đã làm" : "Điều chưa tốt trong ngày"}
          <input
            className={field}
            maxLength={300}
            required
            disabled={locked}
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
        </label>
        {!good && (
          <label>
            Cách cải thiện lần sau *
            <input
              className={field}
              required
              placeholder="Ví dụ: Đặt nhắc nhở sớm hơn 15 phút"
              disabled={locked}
              maxLength={300}
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
            />
          </label>
        )}
        <div className="flex gap-2">
          <button
            className={
              "min-h-11 rounded-lg px-4 text-white disabled:opacity-50 " +
              (good ? "bg-emerald-700" : "bg-indigo-700")
            }
            disabled={locked || !content.trim() || (!good && !plan.trim())}
          >
            {editing ? "Lưu chỉnh sửa" : "Ghi lại"}
          </button>
          {editing && (
            <button
              type="button"
              className="min-h-11 px-3"
              disabled={busy}
              onClick={reset}
            >
              Hủy sửa
            </button>
          )}
        </div>
      </form>
      {full && (
        <p className="text-sm">
          {good
            ? "Tuyệt vời! Bạn đã ghi đủ 5/5 việc tốt trong ngày."
            : "Đủ 2 điều cần cải thiện rồi — hãy tập trung vào việc làm tốt hơn vào ngày mai nhé!"}
        </p>
      )}
      <p role="status" className="text-sm font-medium text-indigo-800">
        {message && (
          <span className="journal-feedback" key={message}>
            {message}
          </span>
        )}
      </p>
    </section>
  );
}
