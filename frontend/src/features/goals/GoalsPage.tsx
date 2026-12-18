import MobileGoals from "./MobileGoals";
import { useState } from "react";
import { useDeviceType } from "../../hooks/useDeviceType";
import {
  CalendarDays,
  CalendarRange,
  Flag,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/api";
import { useWrite } from "../../lib/data";
import { type Goal, type Scope, useGoals } from "./data";
import { GoalEditor } from "./GoalEditor";
import { GoalReview } from "./GoalReview";
import { GoalProgress, GoalStatus } from "./GoalStatus";
import { dateKey, PeriodPicker } from "./period";

const scopes: Scope[] = ["daily", "monthly", "long_term"];
const names = {
  daily: "Theo ngày",
  monthly: "Theo tháng",
  long_term: "Dài hạn",
};
const icons = { daily: CalendarDays, monthly: CalendarRange, long_term: Flag };

function GoalColumn({
  scope,
  period,
  parents,
  childrenByMonth,
  picker,
}: {
  picker: React.ReactNode;
  scope: Scope;
  period?: string;
  parents: Goal[];
  childrenByMonth: Goal[];
}) {
  const query = useGoals(scope, period);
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
  return (
    <div className="space-y-4">
      <div className="goal-toolbar flex flex-wrap items-center justify-between gap-2">
        {picker}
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
        <button className="btn primary" onClick={() => setEditor("new")}>
          <Plus size={16} />
          Thêm mục tiêu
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
                <li key={g.id} id={"goal-" + g.id} className="desk-goal">
                  <div className="min-w-0">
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
                    {g.note && (
                      <p className="whitespace-pre-wrap break-words text-sm text-slate-600">
                        {g.note}
                      </p>
                    )}
                    {children.length > 0 && (
                      <div className="rounded-lg bg-slate-50 p-2">
                        <p className="text-sm">Mục tiêu tháng trực thuộc</p>
                        <GoalProgress rows={children} />
                      </div>
                    )}
                    {g.scope === "long_term" && !g.isCompleted && (
                      <GoalReview goal={g} />
                    )}
                  </div>
                  <div className="desk-goal-actions">
                    <GoalStatus goal={g} />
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
  return useDeviceType().mobile ? <MobileGoals /> : <DesktopGoals />;
}
function DesktopGoals() {
  const [tab, setTab] = useState<Scope>("daily");
  const [day, setDay] = useState(() => dateKey());
  const [month, setMonth] = useState(() => dateKey().slice(0, 7));
  const parents = useGoals("long_term");
  const monthly = useGoals("monthly");
  const daily = useGoals("daily", day);
  const byScope = {
    daily: daily.data,
    monthly: monthly.data?.filter((m) => m.periodKey === month),
    long_term: parents.data,
  };
  const period = tab === "daily" ? day : tab === "monthly" ? month : undefined;
  return (
    <div className="desk-goals">
      <nav aria-label="Phạm vi mục tiêu" className="card">
        <h2>Tiến độ mục tiêu</h2>
        {scopes.map((s) => {
          const Icon = icons[s];
          return (
            <button key={s} aria-pressed={s === tab} onClick={() => setTab(s)}>
              <strong>
                <Icon size={18} />
                {names[s]}
              </strong>
              {byScope[s] && <GoalProgress rows={byScope[s]} />}
            </button>
          );
        })}
      </nav>
      <section className="card" aria-label={names[tab]}>
        <GoalColumn
          key={tab + period}
          scope={tab}
          period={period}
          picker={
            tab === "daily" ? (
              <PeriodPicker value={day} onChange={setDay} />
            ) : tab === "monthly" ? (
              <PeriodPicker value={month} onChange={setMonth} />
            ) : (
              <h2>Mục tiêu dài hạn</h2>
            )
          }
          parents={
            tab === "daily"
              ? (monthly.data ?? []).filter(
                  (m) => m.periodKey === day.slice(0, 7),
                )
              : (parents.data ?? [])
          }
          childrenByMonth={tab === "long_term" ? (monthly.data ?? []) : []}
        />
        {monthly.isError && (
          <button onClick={() => monthly.refetch()}>
            Thử tải lại tiến độ mục tiêu tháng
          </button>
        )}
      </section>
    </div>
  );
}
