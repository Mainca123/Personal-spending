import { useEffect, useRef, useState } from "react";
import {
  useMutation,
  useIsMutating,
  useQueryClient,
} from "@tanstack/react-query";
import { Leaf, Pencil, Sprout, Trash2 } from "lucide-react";
import { apiClient } from "../../lib/api";
import { dateKey } from "../../lib/format";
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
  const desktopInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) desktopInput.current?.focus();
  }, [editing]);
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
  const archived = day.date !== dateKey();
  const locked = archived || busy || (full && !editing);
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
  return (
    <div className="journal-log">
      {archived ? (
        <p className="journal-hint">
          Nhật ký đã khóa · Chỉ xem{!rows.length && " · Không có ghi chép"}
        </p>
      ) : full && !editing ? (
        <p className="journal-hint">
          Bạn đã ghi đủ {limit} {good ? "việc tốt" : "điều cần cải thiện"} trong
          ngày.
        </p>
      ) : (
        <form className="journal-write" onSubmit={submit}>
          <label>
            {good ? "Việc tốt đã làm" : "Điều chưa tốt trong ngày"}
            <input
              ref={desktopInput}
              maxLength={300}
              required
              disabled={locked}
              value={content}
              placeholder={
                good
                  ? "Ví dụ: Giúp bạn sửa xe"
                  : "Ví dụ: Mình đã thức quá khuya"
              }
              onChange={(e) => setContent(e.target.value)}
            />
          </label>
          {!good && (
            <label>
              Cách cải thiện lần sau
              <input
                required
                placeholder="Ví dụ: Đặt nhắc nhở trước giờ ngủ"
                disabled={locked}
                maxLength={300}
                value={plan}
                onChange={(e) => setPlan(e.target.value)}
              />
            </label>
          )}
          <div className="journal-actions">
            <button
              type="submit"
              className="btn primary"
              disabled={locked || !content.trim() || (!good && !plan.trim())}
            >
              {editing ? "Lưu chỉnh sửa" : "Ghi lại"}
            </button>
            {editing && (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={reset}
              >
                Hủy sửa
              </button>
            )}
          </div>
        </form>
      )}
      <p role="status" className="journal-hint">
        {archived ? null : message ? (
          <span className="journal-feedback" key={message}>
            {message}
          </span>
        ) : (
          !full &&
          !editing &&
          (good
            ? "Ghi ít nhất 1 việc tốt mỗi ngày để giữ chuỗi."
            : "Để hoàn thiện nhật ký, hãy ghi 1 việc tốt và 1 điều cần cải thiện.")
        )}
      </p>
      <ul className="journal-list">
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
            {!archived && (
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
                      save.mutate({
                        action: "delete",
                        id: row.id,
                        content: "",
                      });
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
