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
import { useGoalSummary, useWrite } from "../../lib/data";
import { type Goal, type Scope, useGoals } from "./data";
import { GoalEditor } from "./GoalEditor";
import { GoalReview } from "./GoalReview";
import { GoalCounts, GoalStatus } from "./GoalStatus";
import { dateKey, PeriodPicker } from "./period";
import { canPlan, goalLocked, isClosed } from "./outcome";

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
  picker,
}: {
  picker: React.ReactNode;
  scope: Scope;
  period?: string;
}) {
  const query = useGoals(scope, period);
  const locked = goalLocked(period);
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
    (g) => filter === "all" || isClosed(g) === (filter === "done"),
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
          <option value="open">
            {scope === "daily" ? "Chưa chấm" : "Chưa xong"}
          </option>
          <option value="done">
            {scope === "daily" ? "Đã có kết quả" : "Đã xong"}
          </option>
        </select>
        {canPlan(period) && (
          <button className="btn primary" onClick={() => setEditor("new")}>
            <Plus size={16} />
            Thêm mục tiêu
          </button>
        )}
      </div>
      {locked && (
        <p className="muted">
          {canPlan(period)
            ? "Có thể thêm kế hoạch. Chỉ sửa và chấm vào ngày thực hiện."
            : "Kỳ đã khóa · Chỉ xem mục tiêu"}
        </p>
      )}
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
                    {g.incompleteReason && (
                      <p className="text-sm text-slate-600 [overflow-wrap:anywhere]">
                        {g.incompleteReason}
                      </p>
                    )}
                    {g.note && (
                      <p className="whitespace-pre-wrap break-words text-sm text-slate-600">
                        {g.note}
                      </p>
                    )}
                    {!!g.milestones?.total && (
                      <div className="rounded-lg bg-slate-50 p-2">
                        <p className="text-sm">Mục tiêu tháng trực thuộc</p>
                        <GoalCounts {...g.milestones} />
                      </div>
                    )}
                    {g.scope === "long_term" && !g.isCompleted && (
                      <GoalReview goal={g} />
                    )}
                  </div>
                  <div className="desk-goal-actions">
                    <GoalStatus goal={g} />
                    {!locked && (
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
                            if (
                              window.confirm("Xóa mục tiêu “" + g.title + "”?")
                            )
                              remove.mutate(g.id);
                          }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {remove.isError && <p role="alert">{remove.error.message}</p>}
      {editor && (editor === "new" ? canPlan(period) : !locked) && (
        <GoalEditor
          goal={editor === "new" ? undefined : editor}
          scope={scope}
          period={period}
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
  const summary = useGoalSummary(month, day);
  const byScope = {
    daily: summary.data?.daily,
    monthly: summary.data?.monthly,
    long_term: summary.data?.longTerm,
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
              {byScope[s] && <GoalCounts {...byScope[s]} />}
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
        />
        {summary.isError && (
          <button onClick={() => summary.refetch()}>
            Thử tải lại tiến độ mục tiêu
          </button>
        )}
      </section>
    </div>
  );
}
