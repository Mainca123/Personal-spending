import { lazy, Suspense, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronRight, ChartNoAxesCombined } from "lucide-react";
import { CategoryMark } from "../../components/CategoryMark";
import { MonthPicker, AdviceLink } from "../../components/MobileFinance";
import { money } from "../../lib/format";
import type { Overview } from "../../lib/types";
const Charts = lazy(() => import("../../components/FinanceCharts"));
import {
  Tag,
  Utensils,
  Car,
  House,
  ShoppingBag,
  Heart,
  Book,
  Gamepad2,
} from "lucide-react";
import {
  AdaptiveDialog,
  Button,
  Card,
  ErrorText,
  Empty,
} from "../../components/ui";
import { apiClient } from "../../lib/api";
import {
  client,
  transactionResources,
  upsertById,
  useData,
  useDataKey,
  usePeriod,
  useWrite,
} from "../../lib/data";
import type { Budget, Budgets, Category } from "../../lib/types";
import { BudgetMeter } from "./BudgetMeter";
import { BudgetReminder } from "./BudgetReminder";
import { SpendingAdvice, type Proposal } from "./SpendingAdvice";
import { CurrencyInput } from "../../components/ui/CurrencyInput";
import { useDeviceType } from "../../hooks/useDeviceType";
const icons = {
  tag: Tag,
  utensils: Utensils,
  car: Car,
  house: House,
  "shopping-bag": ShoppingBag,
  heart: Heart,
  book: Book,
  gamepad: Gamepad2,
};
const names = [
  "Thẻ",
  "Ăn uống",
  "Di chuyển",
  "Nhà cửa",
  "Mua sắm",
  "Sức khỏe",
  "Học tập",
  "Giải trí",
];
export function CategoryIcon({ category: c }: { category: Category }) {
  const Icon = icons[c.icon as keyof typeof icons] || Tag;
  return <Icon size={20} color={c.color} />;
}
type Editor =
  | { kind: "budget"; item?: Budget; proposal?: Proposal }
  | { kind: "category"; item?: Category };
export default function BudgetsPage() {
  const month = usePeriod((s) => s.month),
    cats = useData<Category[]>("/categories"),
    budgets = useData<Budgets>("/budgets?month=" + month);
  const { mobile } = useDeviceType();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "budgets";
  const [edit, setEdit] = useState<Editor | null>(null);
  const list = budgets.data
    ? [
        ...(budgets.data.overall ? [budgets.data.overall] : []),
        ...budgets.data.byCategory,
      ]
    : [];
  const showBudgets = tab !== "categories";
  const showCategories = tab === "categories";
  const advice = mobile && tab === "advice";
  const overall = budgets.data?.overall;
  return (
    <>
      <h1>
        {mobile
          ? tab === "categories"
            ? "Danh mục chi tiêu"
            : "Ngân sách tháng"
          : "Ngân sách & danh mục"}
      </h1>
      {!advice && (
        <div className="chips">
          <Button
            className={showBudgets ? "primary" : ""}
            onClick={() => setParams({ tab: "budgets" }, { replace: true })}
          >
            Ngân sách
          </Button>
          <Button
            className={tab === "categories" ? "primary" : ""}
            onClick={() => setParams({ tab: "categories" }, { replace: true })}
          >
            Danh mục
          </Button>
        </div>
      )}
      <div className={mobile ? "columns" : "desk-budgets"}>
        {showBudgets && (
          <div className={mobile ? "grid min-w-0 gap-4" : "contents"}>
            {mobile && !advice && (
              <>
                <Card className="pocket-summary">
                  <div className="pocket-heading">
                    <MonthPicker />
                    <button
                      type="button"
                      className="pocket-link"
                      disabled={!budgets.data}
                      onClick={() =>
                        setEdit({ kind: "budget", item: overall ?? undefined })
                      }
                    >
                      {overall ? "Sửa tổng" : "Đặt hạn mức"}
                      <ChevronRight size={16} />
                    </button>
                  </div>
                  {overall ? (
                    <BudgetMeter budget={overall} />
                  ) : (
                    <small>Chưa đặt ngân sách chung</small>
                  )}
                  {budgets.data && (
                    <BudgetReminder month={month} budgets={list} />
                  )}
                </Card>
                <AdviceLink budgets={list} />
                <div>
                  <div className="pocket-heading">
                    <h2>Theo danh mục</h2>
                    <button
                      type="button"
                      className="pocket-link"
                      onClick={() => setEdit({ kind: "budget" })}
                    >
                      + Ngân sách
                    </button>
                  </div>
                  <div className="pocket-list">
                    {budgets.data?.byCategory.map((b) => (
                      <button
                        type="button"
                        key={b.id}
                        className="pocket-row"
                        aria-label={"Sửa ngân sách " + b.categoryName}
                        onClick={() => setEdit({ kind: "budget", item: b })}
                      >
                        <CategoryMark
                          category={cats.data?.find(
                            (c) => c.id === b.categoryId,
                          )}
                        />
                        <span className="pocket-copy">
                          <span className="pocket-sums">
                            <strong>{b.categoryName}</strong>
                            <b>{Math.floor(b.percentUsed)}%</b>
                          </span>
                          <progress
                            value={Math.min(100, b.percentUsed)}
                            max={100}
                            aria-label={b.categoryName}
                            className={b.alertLevel}
                          />
                          <small>
                            {b.budgetType === "min"
                              ? "Tối thiểu · "
                              : b.alertLevel === "exceeded"
                                ? "Đã chạm hạn mức · "
                                : b.alertLevel === "warning"
                                  ? "Sắp vượt · "
                                  : ""}
                            {money(b.spentAmount)} / {money(b.amountLimit)}
                          </small>
                        </span>
                        <ChevronRight size={16} />
                      </button>
                    ))}
                    {budgets.data && !budgets.data.byCategory.length && (
                      <Empty>Chưa có ngân sách theo danh mục.</Empty>
                    )}
                  </div>
                </div>
                <MobileReports month={month} />
              </>
            )}
            {mobile && <ErrorText error={budgets.error || cats.error} />}
            {advice && <MonthPicker />}
            {!mobile && (
              <Card>
                <div className="heading">
                  <h2>Ngân sách tháng</h2>
                  <Button onClick={() => setEdit({ kind: "budget" })}>
                    + Ngân sách
                  </Button>
                </div>
                <ErrorText error={budgets.error || cats.error} />
                {budgets.data && (
                  <BudgetReminder month={month} budgets={list} />
                )}
                {budgets.isLoading
                  ? "Đang tải…"
                  : !list.length && (
                      <Empty>Chưa đặt ngân sách tháng này.</Empty>
                    )}
                {list.map((b) => (
                  <div className="row" key={b.id}>
                    <BudgetMeter budget={b} />
                    <Button
                      onClick={() => setEdit({ kind: "budget", item: b })}
                    >
                      Sửa
                    </Button>
                  </div>
                ))}
              </Card>
            )}
            {(!mobile || advice) && budgets.data && cats.data && (
              <SpendingAdvice
                key={month}
                month={month}
                choose={(proposal) =>
                  setEdit({
                    kind: "budget",
                    item: list.find(
                      (b) => b.categoryId === proposal.categoryId,
                    ),
                    proposal,
                  })
                }
              />
            )}
          </div>
        )}
        {showCategories && (
          <Card className="desk-categories">
            <div className="heading">
              <h2>Danh mục chi tiêu</h2>
              <Button onClick={() => setEdit({ kind: "category" })}>
                + Danh mục
              </Button>
            </div>
            <ErrorText error={cats.error} />
            {cats.data?.map((c) => (
              <div className="row" key={c.id}>
                <CategoryIcon category={c} />
                <strong>{c.name}</strong>
                <Button onClick={() => setEdit({ kind: "category", item: c })}>
                  Sửa
                </Button>
              </div>
            ))}
          </Card>
        )}
      </div>
      {edit && (
        <EditorForm
          edit={edit}
          month={month}
          categories={cats.data || []}
          close={() => setEdit(null)}
        />
      )}
    </>
  );
}
function MobileReports({ month }: { month: string }) {
  const [open, setOpen] = useState(false);
  const stats = useData<Overview>("/stats/overview?month=" + month);
  return (
    <Card>
      <button
        className="pocket-row"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ChartNoAxesCombined size={22} />
        <span className="pocket-copy">
          <strong>Biểu đồ chi tiêu</strong>
          <small>
            {stats.data?.spentChangePercent != null
              ? stats.data.spentChangePercent + "% so với tháng trước"
              : "Theo ngày và danh mục"}
          </small>
        </span>
        <ChevronRight size={17} />
      </button>
      <ErrorText error={stats.error} />
      {open && stats.data && (
        <Suspense fallback="Đang tải…">
          <Charts stats={stats.data} />
        </Suspense>
      )}
    </Card>
  );
}
function EditorForm({
  edit,
  month,
  categories,
  close,
}: {
  edit: Editor;
  month: string;
  categories: Category[];
  close: () => void;
}) {
  const budget = edit.kind === "budget" ? edit.item : undefined,
    category = edit.kind === "category" ? edit.item : undefined;
  const path = edit.kind === "budget" ? "/budgets" : "/categories";
  const categoriesKey = useDataKey("/categories");
  const budgetsKey = useDataKey("/budgets?month=" + month);
  const resources =
    edit.kind === "category"
      ? ["categories", "budgets", "stats"]
      : ["budgets", "stats"];
  const proposal = edit.kind === "budget" ? edit.proposal : undefined;
  const [limit, setLimit] = useState(
    String(proposal?.amountLimit ?? budget?.amountLimit ?? ""),
  );
  const [budgetType, setBudgetType] = useState<Budget["budgetType"]>(
    budget?.budgetType ?? "max",
  );
  const save = useWrite(
    (data: FormData) => {
      const values = Object.fromEntries(data);
      const body =
        edit.kind === "category"
          ? values
          : {
              amountLimit: Number(limit),
              budgetType,
              autoRenew: Boolean(values.autoRenew),
              warnThreshold:
                budgetType === "min" ? 100 : Number(values.warnThreshold),
              ...(!budget && { month, categoryId: values.categoryId || null }),
            };
      return edit.item
        ? apiClient.patch<Category | Budget>(path + "/" + edit.item.id, body)
        : apiClient.post<Category | Budget>(path, body);
    },
    close,
    resources,
    (saved) => {
      if (!saved?.id) return;
      if ("amountLimit" in saved) {
        const row = {
          ...saved,
          categoryName:
            saved.categoryName ??
            categories.find((c) => c.id === saved.categoryId)?.name,
        };
        client.setQueryData<Budgets>(
          budgetsKey,
          (current = { overall: null, byCategory: [] }) =>
            row.categoryId == null
              ? { ...current, overall: row }
              : { ...current, byCategory: upsertById(current.byCategory, row) },
        );
      } else {
        client.setQueryData<Category[]>(categoriesKey, (rows = []) =>
          upsertById(rows, saved),
        );
      }
    },
  );
  const remove = useWrite(
    () => apiClient.delete(path + "/" + edit.item!.id),
    close,
    edit.kind === "category"
      ? ["categories", ...transactionResources]
      : resources,
    () => {
      if (category) {
        client.setQueryData<Category[]>(categoriesKey, (rows) =>
          rows?.filter((c) => c.id !== category.id),
        );
      } else if (budget) {
        client.setQueryData<Budgets>(
          budgetsKey,
          (current) =>
            current && {
              overall:
                current.overall?.id === budget.id ? null : current.overall,
              byCategory: current.byCategory.filter((b) => b.id !== budget.id),
            },
        );
      }
    },
  );
  const busy = save.isPending || remove.isPending;
  return (
    <AdaptiveDialog
      title={
        (edit.item ? "Sửa " : "Thêm ") +
        (edit.kind === "budget" ? "ngân sách" : "danh mục")
      }
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(new FormData(e.currentTarget));
        }}
      >
        {edit.kind === "budget" ? (
          <>
            <label>
              Phạm vi
              <select
                name="categoryId"
                disabled={!!budget}
                defaultValue={budget?.categoryId ?? proposal?.categoryId ?? ""}
              >
                <option value="">Chung cả tháng</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Loại ngân sách
              <select
                name="budgetType"
                value={budgetType}
                onChange={(e) =>
                  setBudgetType(e.target.value === "min" ? "min" : "max")
                }
              >
                <option value="max">Hạn mức chi tối đa</option>
                <option value="min">Mục tiêu tối thiểu (vd: Tiết kiệm)</option>
              </select>
            </label>
            <CurrencyInput
              label={
                budgetType === "min"
                  ? "Mức tối thiểu cần đạt (đ)"
                  : "Hạn mức (đ)"
              }
              value={limit}
              onChange={setLimit}
            />
            <label hidden={budgetType === "min"}>
              Ngưỡng cảnh báo (%)
              <input
                type="number"
                name="warnThreshold"
                disabled={budgetType === "min"}
                min="1"
                max="100"
                required
                defaultValue={budget?.warnThreshold ?? 80}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                name="autoRenew"
                defaultChecked={budget ? budget.autoRenew : true}
              />
              Tự gia hạn hàng tháng
            </label>
          </>
        ) : (
          <>
            <label>
              Tên danh mục
              <input
                name="name"
                required
                maxLength={60}
                defaultValue={category?.name}
              />
            </label>
            <label>
              Biểu tượng
              <select name="icon" defaultValue={category?.icon || "tag"}>
                {category && !Object.hasOwn(icons, category.icon) && (
                  <option>{category.icon}</option>
                )}
                {Object.keys(icons).map((k, i) => (
                  <option key={k} value={k}>
                    {names[i]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Màu sắc
              <input
                type="color"
                name="color"
                defaultValue={category?.color || "#228675"}
              />
            </label>
          </>
        )}
        <ErrorText error={save.error || remove.error} />
        <Button type="submit" className="primary" disabled={busy}>
          Lưu thay đổi
        </Button>
        {edit.item && (
          <Button
            className="danger"
            disabled={busy}
            onClick={() => {
              if (confirm("Xóa mục này?")) remove.mutate();
            }}
          >
            Xóa
          </Button>
        )}
      </form>
    </AdaptiveDialog>
  );
}
