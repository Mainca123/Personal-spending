import { useState } from "react";
import { Link } from "react-router-dom";
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Sparkles,
} from "lucide-react";
import { CategoryMark } from "./CategoryMark";
import { BankReference } from "./BankReference";
import { usePeriod } from "../lib/data";
import { dateKey, dateTime, money, expenseLocked } from "../lib/format";
import type { Budget, Category, Transaction } from "../lib/types";
import { useAuth } from "../lib/api";
import { AdaptiveDialog, Button } from "./ui";
import { checkPending, rememberPending } from "../hooks/useReturnFromBank";
import { ExpenseForm } from "../features/expenses/ExpenseForm";
import { ReceiptDetailsView } from "../features/expenses/ReceiptDetailsBox";
import { MoveToGroupDialog } from "../features/groups/MoveToGroupDialog";
import {
  hasReceiptDetails,
  isEditableExpense,
  receiptSummaryLabel,
} from "../lib/receiptImage";

export function MonthPicker() {
  const month = usePeriod((s) => s.month);
  return (
    <label className="pocket-month">
      <CalendarDays size={18} />
      Tháng {Number(month.slice(5))}/{month.slice(0, 4)}
      <ChevronDown size={16} />
      <input
        type="month"
        aria-label="Chọn tháng"
        value={month}
        onChange={(e) => {
          const next = e.currentTarget.value;
          if (/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(next))
            usePeriod.setState({ month: next });
        }}
      />
    </label>
  );
}

export function AdviceLink({ budgets }: { budgets: Budget[] }) {
  const alert = budgets
    .filter((b) => b.budgetType !== "min" && b.alertLevel !== "safe")
    .sort((a, b) => b.percentUsed - a.percentUsed)[0];
  const title = alert
    ? (alert.categoryName || "Ngân sách tháng") +
      (alert.remainingAmount < 0
        ? " đã vượt " + money(-alert.remainingAmount)
        : " đã dùng " + Math.floor(alert.percentUsed) + "% hạn mức")
    : "Xem lại chi tiêu trong tháng";
  return (
    <Link
      className={"pocket-advice" + (alert ? " warn" : "")}
      to="/budgets?tab=advice"
    >
      <Sparkles size={22} />
      <span className="pocket-copy">
        <strong>{title}</strong>
        <small>Xem gợi ý chi tiêu của AI</small>
      </span>
      <ChevronRight size={18} />
    </Link>
  );
}

export function dayLabel(date: string) {
  const today = dateKey(),
    previous = new Date(today + "T12:00:00Z");
  previous.setUTCDate(previous.getUTCDate() - 1);
  const name =
    date === today
      ? "Hôm nay"
      : date === previous.toISOString().slice(0, 10)
        ? "Hôm qua"
        : "";
  return (
    (name ? name + " · " : "") + date.slice(5).split("-").reverse().join("/")
  );
}
export function DayHeading({ day, total }: { day: string; total?: number }) {
  return (
    <span className="ledger-day">
      <span>{dayLabel(day)}</span>
      {total !== undefined && <strong>Tổng chi {money(total)}</strong>}
    </span>
  );
}
export function MobileTransactions({
  rows,
  categories,
  dailyTotals,
  compact = false,
}: {
  rows: Transaction[];
  categories: Category[];
  dailyTotals?: Record<string, number>;
  compact?: boolean;
}) {
  const [selected, select] = useState<Transaction>();
  const [editing, setEditing] = useState<Transaction>();
  const [moving, setMoving] = useState<Transaction>();
  const user = useAuth((s) => s.session!.user.id);
  const groups = new Map<string, Transaction[]>();
  for (const t of rows) {
    if (t.status === "cancelled") continue;
    const day = compact ? "recent" : dateKey(new Date(t.transactionDate));
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day)!.push(t);
  }
  function open(t: Transaction) {
    if (t.status === "pending" && !expenseLocked(t.transactionDate)) {
      rememberPending(user, { id: t.id, auto: !!t.trackingCode });
      checkPending();
    } else select(t);
  }
  return (
    <>
      {Array.from(groups, ([day, items]) => (
        <section
          key={day}
          className="pocket-group"
          data-today={day === dateKey() ? "true" : undefined}
        >
          {!compact && (
            <h2>
              <DayHeading day={day} total={dailyTotals?.[day]} />
            </h2>
          )}
          <div className="pocket-list">
            {items.map((t) => {
              const c = categories.find((c) => c.id === t.categoryId);
              const stamp = dateTime(t.transactionDate);
              const when =
                compact && dateKey(new Date(t.transactionDate)) !== dateKey()
                  ? stamp
                  : (stamp.match(/\d{1,2}:\d{2}/)?.[0] ?? stamp);
              const archived = expenseLocked(t.transactionDate);
              const action = archived
                ? "Chi tiết"
                : t.status === "pending"
                  ? "Kiểm tra"
                  : hasReceiptDetails(t.receiptDetails)
                    ? "Chi tiết"
                    : isEditableExpense(t.source)
                      ? "Sửa"
                      : "Chi tiết";
              const name =
                (t.description !== t.trackingCode && t.description) ||
                t.recipientName ||
                c?.name ||
                "Khoản chi";
              return (
                <button
                  type="button"
                  key={t.id}
                  className="pocket-row"
                  onClick={() => open(t)}
                  aria-label={[action, name, t.sepayReference, money(t.amount)]
                    .filter(Boolean)
                    .join(" · ")}
                >
                  <CategoryMark category={c} />
                  <span className="pocket-copy">
                    <strong>{name}</strong>
                    {!compact && <BankReference tx={t} />}
                    <small>
                      {c?.name || "Khác"} · {when}
                      {hasReceiptDetails(t.receiptDetails)
                        ? ` · ${receiptSummaryLabel(t.receiptDetails)}`
                        : ""}
                    </small>
                    {t.status === "pending" && (
                      <small className="pocket-status">
                        {archived
                          ? "Chờ xác nhận · Đã khóa"
                          : "Chờ xác nhận · Kiểm tra"}
                      </small>
                    )}
                  </span>
                  <strong className="pocket-price">{money(t.amount)}</strong>
                  <ChevronRight size={16} />
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {selected &&
        (isEditableExpense(selected.source) &&
        !hasReceiptDetails(selected.receiptDetails) &&
        !expenseLocked(selected.transactionDate) ? (
          <ExpenseForm item={selected} close={() => select(undefined)} />
        ) : (
          <AdaptiveDialog
            title="Chi tiết khoản chi"
            onClose={() => select(undefined)}
          >
            <div className="pocket-copy receipt-detail-dialog">
              <h2>{money(selected.amount)}</h2>
              <p>
                {(selected.description !== selected.trackingCode &&
                  selected.description) ||
                  "Khoản chi"}
              </p>
              <BankReference tx={selected} />
              <small>
                {dateTime(selected.transactionDate)} ·{" "}
                {selected.status === "pending" ? "Chờ xác nhận" : "Đã ghi nhận"}
              </small>
              {expenseLocked(selected.transactionDate) && (
                <small>Tháng đã khóa · Chỉ xem khoản chi</small>
              )}
              {selected.recipientName && <p>{selected.recipientName}</p>}
              {selected.recipientAccount && <p>{selected.recipientAccount}</p>}
              <ReceiptDetailsView details={selected.receiptDetails} />
              {(isEditableExpense(selected.source) ||
                (selected.direction === "out" &&
                  selected.status === "confirmed")) &&
                !expenseLocked(selected.transactionDate) && (
                  <div className="chips">
                    {isEditableExpense(selected.source) && (
                      <Button
                        type="button"
                        onClick={() => {
                          const target = selected;
                          select(undefined);
                          setEditing(target);
                        }}
                      >
                        Sửa khoản chi
                      </Button>
                    )}
                    {selected.direction === "out" &&
                      selected.status === "confirmed" && (
                        <Button
                          type="button"
                          onClick={() => {
                            const target = selected;
                            select(undefined);
                            setMoving(target);
                          }}
                        >
                          Tách sang nhóm
                        </Button>
                      )}
                  </div>
                )}
            </div>
          </AdaptiveDialog>
        ))}
      {editing && (
        <ExpenseForm item={editing} close={() => setEditing(undefined)} />
      )}
      {moving && (
        <MoveToGroupDialog
          item={moving}
          close={() => setMoving(undefined)}
          moved={() => setMoving(undefined)}
        />
      )}
    </>
  );
}
