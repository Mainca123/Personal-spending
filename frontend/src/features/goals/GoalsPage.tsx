import { useState } from "react";
import { useDeviceType } from "../../hooks/useDeviceType";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/api";
import { useWrite } from "../../lib/data";
import { type Goal, type Scope, useGoals } from "./data";
import { GoalEditor } from "./GoalEditor";
import { GoalReview } from "./GoalReview";
import { GoalProgress, GoalStatus } from "./GoalStatus";
import { dateKey, PeriodPicker } from "./period";

const scopes: Scope[] = ["daily", "monthly", "long_term"];
const names = { daily: "Ngày", monthly: "Tháng", long_term: "Dài hạn" };

function GoalColumn({
  scope,
  period,
  parents,
  childrenByMonth,
}: {
  scope: Scope;
  period?: string;
  parents: Goal[];
  childrenByMonth: Goal[];
}) {
  const query = useGoals(scope, period);
  const { mobile } = useDeviceType();
  const client = useQueryClient();
  const [filter, setFilter] = useState("all");
  const [editor, setEditor] = useState<Goal | "new" | null>(null);
  const remove = useWrite(
    (id: string) => apiClient.delete("/goals/" + id),
    undefined,
    ["goals"],
    (_, id) =>
      client.setQueriesData<Goal[]>({ queryKey: ["goals", scope] }, (rows) =>
        rows?.filter((row) => row.id !== id),
      ),
  );
  const rows = query.data ?? [];
  const visible = rows.filter(
    (g) => filter === "all" || g.isCompleted === (filter === "done"),
  );
  if (mobile && scope === "long_term")
    visible.sort((a, b) => Number(a.isCompleted) - Number(b.isCompleted));
  const compact = mobile && scope !== "long_term";
  return (
    <div className="space-y-4">
      <div className="goal-toolbar flex flex-wrap items-center justify-between gap-2">
        <select
          className="min-h-11 rounded-lg border border-slate-200 px-2"
          aria-label="Lọc trạng thái"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">Tất cả</option>
          <option value="open">Chưa xong</option>
          <option value="done">Đã xong</option>
        </select>
        <button
          className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-teal-700 px-3 text-white"
          onClick={() => setEditor("new")}
        >
          <Plus size={16} />
          Thêm
        </button>
      </div>
      {query.isPending ? (
        <p>Đang tải mục tiêu…</p>
      ) : query.isError ? (
        <button onClick={() => query.refetch()}>
          Tải mục tiêu thất bại · Thử lại
        </button>
      ) : (
        <>
          <GoalProgress rows={rows} />
          {!visible.length && (
            <p className="py-4 text-sm text-slate-500">
              {rows.length
                ? "Chưa có mục tiêu khớp bộ lọc."
                : "Chưa có mục tiêu trong kỳ này."}
            </p>
          )}
          <ul className="divide-y divide-slate-200">
            {visible.map((g) => {
              const children = childrenByMonth.filter(
                (m) => m.parentId === g.id,
              );
              return (
                <li
                  key={g.id}
                  id={"goal-" + g.id}
                  className={compact ? "space-y-2 py-2" : "space-y-2 py-4"}
                >
                  {!compact && (
                    <>
                      <p className="text-xs text-slate-600">
                        Ưu tiên {["", "cao", "trung bình", "thấp"][g.priority]}
                      </p>
                      <h3
                        className={
                          "break-words font-semibold " +
                          (g.isCompleted ? "text-slate-500 line-through" : "")
                        }
                      >
                        {g.title}
                      </h3>
                    </>
                  )}
                  {!compact && g.note && (
                    <p className="whitespace-pre-wrap break-words text-sm text-slate-600">
                      {g.note}
                    </p>
                  )}
                  {children.length > 0 && (
                    <div className="rounded-lg bg-slate-50 p-2">
                      <p className="text-sm">Mục tiêu tháng trực thuộc</p>
                      <GoalProgress rows={children} />
                      {mobile &&
                        children.map((m) => (
                          <p className="pocket-step" key={m.id}>
                            {m.isCompleted ? "✓" : "○"} {m.periodKey} ·{" "}
                            {m.title}
                          </p>
                        ))}
                    </div>
                  )}
                  {g.scope === "long_term" && !g.isCompleted && (
                    <GoalReview goal={g} />
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <GoalStatus goal={g} compact={compact} />
                    <div className="flex">
                      <button
                        className="grid size-11 place-items-center"
                        aria-label={"Sửa " + g.title}
                        onClick={() => setEditor(g)}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        className="grid size-11 place-items-center"
                        aria-label={"Xóa " + g.title}
                        disabled={remove.isPending}
                        onClick={() => {
                          if (window.confirm("Xóa mục tiêu “" + g.title + "”?"))
                            remove.mutate(g.id);
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                  {compact && g.note && (
                    <p className="whitespace-pre-wrap break-words pl-7 text-sm text-slate-600">
                      {g.note}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {remove.isError && (
        <p role="alert">Chưa xóa được mục tiêu. Vui lòng thử lại.</p>
      )}
      {editor && (
        <GoalEditor
          goal={editor === "new" ? undefined : editor}
          scope={scope}
          period={period}
          parents={parents}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
}

export default function GoalsPage() {
  const [tab, setTab] = useState<Scope>("daily");
  const [day, setDay] = useState(() => dateKey());
  const [month, setMonth] = useState(() => dateKey().slice(0, 7));
  const parents = useGoals("long_term");
  const monthly = useGoals("monthly");
  const { mobile } = useDeviceType();
  const focus = parents.data?.find((g) => !g.isCompleted);
  return (
    <div className="space-y-5 text-slate-900">
      <h1 className="text-3xl font-semibold tracking-tight">Mục tiêu</h1>
      {mobile && tab !== "long_term" && (
        <section className="pocket-plan">
          <small>Mục tiêu dài hạn</small>
          <h2>{focus?.title ?? "Lập kế hoạch dài hạn"}</h2>
          {focus && (
            <>
              <progress
                max={100}
                value={
                  focus.review?.progress ??
                  (focus.steps?.total
                    ? (focus.steps.done * 100) / focus.steps.total
                    : 0)
                }
                aria-label="Tiến độ dài hạn"
              />
              <small>
                {focus.review
                  ? "AI đánh giá " +
                    focus.review.progress +
                    "% · " +
                    focus.review.nextStep
                  : focus.steps?.total
                    ? focus.steps.done +
                      "/" +
                      focus.steps.total +
                      " bước đã xong"
                    : "Liên kết các mục tiêu tháng để theo dõi tiến độ."}
              </small>
            </>
          )}
          <button className="btn" onClick={() => setTab("long_term")}>
            {focus ? "Xem lộ trình và đánh giá" : "Mở mục tiêu dài hạn"}
          </button>
        </section>
      )}
      <nav
        aria-label="Phạm vi mục tiêu"
        className="flex gap-1 rounded-xl bg-slate-100 p-1 lg:hidden"
      >
        {scopes.map((s) => (
          <button
            key={s}
            aria-pressed={s === tab}
            onClick={() => setTab(s)}
            className={
              "min-h-11 flex-1 rounded-lg " +
              (s === tab ? "bg-white font-semibold shadow-sm" : "")
            }
          >
            {names[s]}
          </button>
        ))}
      </nav>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        {scopes.map((s) => (
          <section
            key={s}
            aria-label={"Mục tiêu " + names[s].toLowerCase()}
            className={
              "min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 " +
              (s !== tab ? "hidden lg:block" : "")
            }
          >
            {!mobile && (
              <h2 className="text-xl font-semibold">
                Mục tiêu {names[s].toLowerCase()}
              </h2>
            )}
            {s === "daily" && <PeriodPicker value={day} onChange={setDay} />}
            {s === "monthly" && (
              <PeriodPicker value={month} onChange={setMonth} />
            )}
            <GoalColumn
              key={s === "daily" ? day : s === "monthly" ? month : s}
              scope={s}
              period={s === "daily" ? day : s === "monthly" ? month : undefined}
              parents={
                s === "daily"
                  ? (monthly.data ?? []).filter(
                      (m) => m.periodKey === day.slice(0, 7),
                    )
                  : (parents.data ?? [])
              }
              childrenByMonth={s === "long_term" ? (monthly.data ?? []) : []}
            />
            {s === "long_term" && monthly.isError && (
              <button onClick={() => monthly.refetch()}>
                Thử tải lại tiến độ mục tiêu tháng
              </button>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
