import { useState } from "react";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  Check,
  X,
  ChevronRight,
  Flag,
  LockKeyhole,
  Pencil,
  Plus,
  Target,
} from "lucide-react";
import {
  FocusHero,
  FocusScreen,
  periodLabel,
} from "../../components/MobileFocus";
import { apiClient } from "../../lib/api";
import { useGoalDay, useWrite } from "../../lib/data";
import {
  useGoals,
  averageProgress,
  goalTreeKey,
  type Goal,
  type Scope,
} from "./data";
import { dateKey, PeriodPicker } from "./period";
import { GoalEditor } from "./GoalEditor";
import { GoalReview } from "./GoalReview";
import { ProgressEditor, ResultLabel } from "./GoalStatus";
import {
  canPlan,
  canReceiveChildren,
  goalLocked,
  goalResult,
  isClosed,
} from "./outcome";
import { periodLocked } from "../../lib/format";

const count = (rows: Goal[]) => rows.filter(isClosed).length;
const priority = (g: Goal) =>
  "Ưu tiên " + ["", "cao", "trung bình", "thấp"][g.priority];
const label = (g: Goal) => (g.periodKey ? periodLabel(g.periodKey) : "Dài hạn");

function GoalRow({
  goal,
  caption,
  open,
}: {
  goal: Goal;
  caption: string;
  open: (id: string) => void;
}) {
  const [updating, setUpdating] = useState(false);
  const archived = goalLocked(goal.periodKey);
  const result = goalResult(goal);
  const big = goal.scope === "long_term";
  return (
    <li className="focus-task">
      {archived ? (
        <span className="pocket-symbol">
          <LockKeyhole size={18} />
        </span>
      ) : big ? (
        <span className="pocket-symbol" data-tone="car">
          <Flag size={19} />
        </span>
      ) : (
        <button
          type="button"
          className="focus-check"
          aria-pressed={!!result}
          data-failed={result?.percent === 0}
          aria-label={(result ? "Sửa tiến độ " : "Hoàn thành ") + goal.title}
          onClick={() => setUpdating(true)}
        >
          <span>
            {result &&
              (result.percent === 0 ? (
                <X size={17} />
              ) : (
                <Check size={17} strokeWidth={3} />
              ))}
          </span>
        </button>
      )}
      <button className="focus-open" onClick={() => open(goal.id)}>
        <span className="pocket-copy">
          <strong
            className={goal.isCompleted ? "line-through text-slate-500" : ""}
          >
            {goal.title}
          </strong>
          <ResultLabel goal={goal} />
          <small>{caption}</small>
        </span>
        <ChevronRight size={17} />
      </button>
      {updating && !archived && (
        <ProgressEditor goal={goal} close={() => setUpdating(false)} />
      )}
    </li>
  );
}

function GoalDetail({
  goal,
  childrenList,
  parent,
  open,
  close,
  edit,
  add,
  refreshing,
}: {
  goal: Goal;
  childrenList: Goal[];
  parent?: Goal;
  open: (id: string) => void;
  close: () => void;
  edit: () => void;
  add: () => void;
  refreshing: boolean;
}) {
  const [updating, setUpdating] = useState(false);
  const archived = goalLocked(goal.periodKey);
  const pending = useIsMutating({ mutationKey: ["toggle-goal"] }) > 0;
  const big = goal.scope === "long_term";
  const locked =
    big && !goal.isCompleted && (!goal.review?.ready || pending || refreshing);
  const done = count(childrenList);
  return (
    <FocusScreen
      title={big ? "Lộ trình" : "Chi tiết mục tiêu"}
      close={close}
      busy={updating && !archived}
    >
      <div className="focus-scroll">
        <section className="card focus-stack">
          <div className="pocket-heading">
            <span className="focus-label">
              <Flag size={15} />
              {label(goal)}
            </span>
            {!archived && (
              <button className="pocket-link" onClick={edit}>
                <Pencil size={16} />
                Sửa
              </button>
            )}
          </div>
          <h2>{goal.title}</h2>
          <small>{priority(goal)}</small>
          {goalResult(goal) ? (
            <ResultLabel goal={goal} />
          ) : (
            <strong>
              {goal.scope === "daily"
                ? archived
                  ? "Chưa đến ngày"
                  : "Chưa chấm · Chốt trước 0 giờ"
                : "Chưa hoàn thành"}
            </strong>
          )}
          {goal.incompleteReason && (
            <p className="[overflow-wrap:anywhere]">{goal.incompleteReason}</p>
          )}
          {archived && <small>Kỳ đã khóa · Chỉ xem mục tiêu</small>}
          {locked && (
            <button
              className="btn"
              disabled={pending || refreshing}
              onClick={() => setUpdating(true)}
            >
              Cập nhật tiến độ
            </button>
          )}
          {goal.note && <p className="whitespace-pre-wrap">{goal.note}</p>}
          {parent && (
            <button className="pocket-row" onClick={() => open(parent.id)}>
              <Target size={22} />
              <span className="pocket-copy">
                <small>
                  Thuộc mục tiêu{" "}
                  {parent.scope === "monthly" ? "tháng" : "dài hạn"}
                </small>
                <strong>{parent.title}</strong>
              </span>
              <ChevronRight size={17} />
            </button>
          )}
          {childrenList.length > 0 && (
            <>
              <progress
                aria-label="Tiến độ các mốc"
                value={averageProgress(childrenList)}
                max={100}
              />
              <small>
                {done}/{childrenList.length}{" "}
                {big ? "mốc tháng đã xong" : "việc đã có kết quả"}
              </small>
            </>
          )}
        </section>
        {goal.scope !== "daily" && (
          <section>
            <div className="pocket-heading">
              <h2>{big ? "Các mốc theo tháng" : "Việc theo ngày"}</h2>
              {!archived &&
                canReceiveChildren(goal) &&
                (big || (goal.periodKey ?? "") >= dateKey().slice(0, 7)) && (
                  <button className="pocket-link" onClick={add}>
                    <Plus size={16} />
                    {big ? "Thêm mốc" : "Thêm việc"}
                  </button>
                )}
            </div>
            {childrenList.length ? (
              <ul className="pocket-list">
                {childrenList.map((g) => (
                  <GoalRow key={g.id} goal={g} caption={label(g)} open={open} />
                ))}
              </ul>
            ) : (
              <p>Chưa có {big ? "mốc tháng" : "việc theo ngày"}.</p>
            )}
          </section>
        )}
        {big && !goal.isCompleted && (
          <GoalReview goal={goal} disabled={pending || refreshing} />
        )}
      </div>
      {!archived && (
        <button
          className="btn primary focus-submit"
          disabled={locked || pending}
          onClick={() => setUpdating(true)}
        >
          {locked ? <LockKeyhole size={18} /> : <Check size={19} />}
          {goalResult(goal) && !locked ? "Sửa tiến độ" : "Hoàn thành mục tiêu"}
        </button>
      )}
      {updating && !archived && (
        <ProgressEditor
          goal={goal}
          close={() => setUpdating(false)}
          saved={close}
        />
      )}
    </FocusScreen>
  );
}

type Editor = { goal?: Goal; parent?: Goal };
export default function MobileGoals() {
  const client = useQueryClient();
  const today = useGoalDay();
  const [scope, setScope] = useState<Scope>("daily");
  const [day, setDay] = useState(() => dateKey());
  const [month, setMonth] = useState(() => dateKey().slice(0, 7));
  const [picker, setPicker] = useState(false);
  const [path, setPath] = useState<string[]>([]);
  const [editor, setEditor] = useState<Editor>();
  const period =
    scope === "daily" ? day : scope === "monthly" ? month : undefined;
  const query = useGoals(scope === "long_term" ? scope : undefined, period);
  const archived = !canPlan(period);
  const selected = path.at(-1);
  const detail = useGoals(undefined, selected, !!selected);
  const open = (id: string) =>
    setPath((p) =>
      p.includes(id) ? p.slice(0, p.indexOf(id) + 1) : [...p, id],
    );
  const close = () => setPath((p) => p.slice(0, -1));
  const remove = useWrite(
    (id: string) => apiClient.delete("/goals/" + id),
    () => {
      setEditor(undefined);
      close();
    },
    ["goals"],
    (_, id) => {
      client.setQueriesData<Goal[]>({ queryKey: goalTreeKey }, (rows) =>
        rows?.filter((g) => g.id !== id),
      );
    },
  );
  const rows = query.data ?? [];
  const lookup = new Map(rows.map((g) => [g.id, g]));
  const related = detail.data ?? [];
  const current = related.find((g) => g.id === selected);
  const list = rows.filter(
    (g) => g.scope === scope && (!period || g.periodKey === period),
  );
  const done = count(list);
  const missed = list.filter((g) => goalResult(g)?.missed).length;
  const daily = scope === "daily";
  const plans = rows.filter((g) => g.scope === "long_term" && !g.isCompleted);
  function group(completed: boolean, title: string) {
    const group = list.filter((g) => isClosed(g) === completed);
    if (!group.length) return null;
    return (
      <section>
        <div className="pocket-heading">
          <h2>
            {title} · {group.length}
          </h2>
        </div>
        <ul className="pocket-list">
          {group.map((g) => {
            const caption =
              g.scope === "long_term"
                ? g.isCompleted
                  ? "Đã hoàn thành"
                  : g.steps?.total
                    ? g.steps.done +
                      "/" +
                      g.steps.total +
                      " bước · Xem lộ trình"
                    : "Chưa có mốc tháng"
                : (lookup.get(g.parentId ?? "")?.title ?? priority(g));
            return (
              <GoalRow key={g.id} goal={g} caption={caption} open={open} />
            );
          })}
        </ul>
      </section>
    );
  }
  function saved(goal: Goal) {
    if (!editor?.parent && !editor?.goal) {
      setScope(goal.scope);
      if (goal.periodKey)
        (goal.scope === "daily" ? setDay : setMonth)(goal.periodKey);
      window.scrollTo(0, 0);
    }
    setEditor(undefined);
  }
  const editing = editor?.goal;
  const owner = editor?.parent;
  const editScope =
    editing?.scope ??
    (owner ? (owner.scope === "long_term" ? "monthly" : "daily") : scope);
  const editPeriod =
    editing?.periodKey ??
    (editScope === "monthly"
      ? periodLocked(month)
        ? dateKey().slice(0, 7)
        : month
      : owner?.periodKey && owner.periodKey !== day.slice(0, 7)
        ? owner.periodKey === dateKey().slice(0, 7)
          ? dateKey()
          : owner.periodKey + "-01"
        : day < dateKey()
          ? dateKey()
          : day);
  return (
    <>
      <div className="focus-tabs" role="group" aria-label="Phạm vi mục tiêu">
        {(["daily", "monthly", "long_term"] as const).map((s, i) => (
          <button
            key={s}
            aria-pressed={scope === s}
            onClick={() => {
              setScope(s);
              setPicker(false);
            }}
          >
            {[day === today ? "Hôm nay" : "Ngày", "Tháng", "Dài hạn"][i]}
          </button>
        ))}
      </div>
      {query.isPending ? (
        <p>Đang tải mục tiêu…</p>
      ) : query.isError ? (
        <button className="btn" onClick={() => query.refetch()}>
          Tải mục tiêu thất bại · Thử lại
        </button>
      ) : (
        <>
          <FocusHero
            label={period ? periodLabel(period) : "Mục tiêu dài hạn"}
            title={
              <>
                <em>
                  {done - missed}/{list.length}
                </em>{" "}
                {daily ? "đã chấm" : "đã xong"}
              </>
            }
            subtitle={
              !list.length
                ? "Chưa có mục tiêu"
                : daily
                  ? "TB " +
                    averageProgress(list) +
                    "% · " +
                    (missed
                      ? "Bỏ lỡ " + missed + " việc"
                      : archived || done === list.length
                        ? "Đã chấm đủ"
                        : day > today
                          ? "Chưa đến ngày"
                          : "Chấm trước 0 giờ")
                  : done === list.length
                    ? "Đã xong tất cả"
                    : "Còn " + (list.length - done) + " mục tiêu"
            }
            progress={averageProgress(list)}
          />
          {period && (
            <div className="pocket-heading">
              <button
                className="pocket-link"
                aria-expanded={picker}
                onClick={() => setPicker(!picker)}
              >
                <CalendarDays size={17} />
                Đổi {scope === "daily" ? "ngày" : "tháng"}
              </button>
              {plans.length > 0 && (
                <button
                  className="pocket-link"
                  onClick={() =>
                    plans.length === 1
                      ? open(plans[0].id)
                      : setScope("long_term")
                  }
                >
                  Xem lộ trình
                  <ChevronRight size={16} />
                </button>
              )}
            </div>
          )}
          {period && picker && (
            <PeriodPicker
              value={period}
              onChange={scope === "daily" ? setDay : setMonth}
            />
          )}
          {group(
            false,
            scope === "daily"
              ? day > dateKey()
                ? "Đã lên kế hoạch"
                : "Chưa chấm"
              : scope === "monthly"
                ? "Mốc cần đạt"
                : "Đang theo dõi",
          )}
          {group(true, daily ? "Đã có kết quả" : "Đã xong")}
          {archived && <p className="card">Kỳ đã khóa · Chỉ xem mục tiêu</p>}
          {daily && day > dateKey() && (
            <p className="card">Chỉ sửa và chấm vào ngày thực hiện.</p>
          )}
          {!archived && !list.length && (
            <p className="card">Chọn “Thêm mục tiêu” để bắt đầu.</p>
          )}
        </>
      )}
      {!archived && (
        <div className="focus-dock">
          <button
            className="btn primary"
            disabled={query.isPending}
            onClick={() => setEditor({})}
          >
            <Plus size={20} />
            Thêm mục tiêu
          </button>
        </div>
      )}
      {selected && !current && !editor && (
        <FocusScreen title="Chi tiết mục tiêu" close={close} busy={false}>
          {detail.isPending ? (
            <p>Đang tải…</p>
          ) : (
            <button className="btn" onClick={() => detail.refetch()}>
              Thử tải lại mục tiêu
            </button>
          )}
        </FocusScreen>
      )}
      {current && !editor && (
        <GoalDetail
          key={current.id}
          goal={current}
          parent={related.find((g) => g.id === current.parentId)}
          childrenList={related
            .filter((g) => g.parentId === current.id)
            .sort((a, b) =>
              (a.periodKey ?? "").localeCompare(b.periodKey ?? ""),
            )}
          refreshing={detail.isFetching || detail.isError}
          open={open}
          close={close}
          edit={() => {
            remove.reset();
            setEditor({ goal: current });
          }}
          add={() => setEditor({ parent: current })}
        />
      )}
      {editor && (
        <GoalEditor
          scope={editScope}
          period={editScope === "long_term" ? undefined : editPeriod}
          goal={editing}
          onClose={() => setEditor(undefined)}
          mobile={{
            parent: owner,
            onSaved: saved,
            onDelete: editing
              ? () => {
                  if (window.confirm("Xóa mục tiêu “" + editing.title + "”?"))
                    remove.mutate(editing.id);
                }
              : undefined,
            deleting: remove.isPending,
            deleteError: remove.error,
          }}
        />
      )}
    </>
  );
}
