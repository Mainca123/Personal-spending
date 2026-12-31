import { Fragment, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge, Button, Card, Empty, ErrorText } from "../../components/ui";
import { CategorySelect } from "../../components/ui/CategorySelect";
import { apiClient, useAuth } from "../../lib/api";
import { dataKey, useData, usePeriod } from "../../lib/data";
import {
  dateKey,
  dateTime,
  money,
  expenseLocked,
  periodLocked,
} from "../../lib/format";
import {
  accountLabel,
  type Category,
  type Account,
  type Transaction,
} from "../../lib/types";
import { useDeviceType } from "../../hooks/useDeviceType";
import { useSearchParams } from "react-router-dom";
import {
  MobileTransactions,
  DayHeading,
  MonthPicker,
} from "../../components/MobileFinance";
import type { Overview } from "../../lib/types";
import { ExpenseForm } from "./ExpenseForm";
import { MoveToGroupDialog } from "../groups/MoveToGroupDialog";
import { ReceiptDetailsContent } from "./ReceiptDetailsBox";
import { BankReference } from "../../components/BankReference";
import { checkPending, rememberPending } from "../../hooks/useReturnFromBank";
import {
  hasReceiptDetails,
  isEditableExpense,
  receiptSummaryLabel,
} from "../../lib/receiptImage";
const statuses = {
  confirmed: "Đã ghi nhận",
  pending: "Chờ xác nhận",
};
function MonthTotal({
  month,
  categoryName,
  filteredTotal,
}: {
  month: string;
  categoryName?: string;
  filteredTotal?: number;
}) {
  const stats = useData<Overview>("/stats/overview?month=" + month);
  if (categoryName) {
    return (
      <small>
        Tổng chi {categoryName}{" "}
        <strong>{filteredTotal != null ? money(filteredTotal) : "—"}</strong>
      </small>
    );
  }
  return (
    <small>
      Tổng chi tháng{" "}
      <strong>{stats.data ? money(stats.data.totalSpent) : "—"}</strong>
    </small>
  );
}
export default function ExpensesPage() {
  const month = usePeriod((s) => s.month);
  const [params] = useSearchParams();
  const initial = params.get("category") ?? "";
  return <ExpenseList key={month + initial} month={month} initial={initial} />;
}
function ExpenseList({ month, initial }: { month: string; initial: string }) {
  const [category, setCategory] = useState(initial),
    [status, setStatus] = useState(""),
    [search, setSearch] = useState(""),
    [term, setTerm] = useState(""),
    [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [moving, setMoving] = useState<Transaction | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const params = new URLSearchParams({
    month,
    direction: "out",
    page: String(page),
    limit: "20",
  });
  if (category) params.set("categoryId", category);
  if (status) params.set("status", status);
  if (term) params.set("search", term);
  const path = "/transactions?" + params,
    user = useAuth((s) => s.session?.user.id);
  const tx = useQuery({
    queryKey: [...dataKey(path, user), "paginated"],
    queryFn: () => apiClient.list<Transaction>(path),
  });
  const cats = useData<Category[]>("/categories"),
    accounts = useData<Account[]>("/banks/accounts");
  const rows = tx.data?.data.filter((t) => t.status !== "cancelled") || [],
    total = tx.data?.meta?.total || 0;
  const maxPage = Math.max(1, Math.ceil(total / 20));
  useEffect(() => {
    if (tx.data && page > maxPage) setPage(maxPage);
  }, [tx.data, page, maxPage]);
  const days = rows.map((t) => dateKey(new Date(t.transactionDate)));
  const dailyTotals = tx.data?.meta?.dailyTotals ?? {};
  if (!tx.data?.meta?.dailyTotals && total <= rows.length) {
    rows.forEach((t, i) => {
      const day = days[i];
      dailyTotals[day] =
        (dailyTotals[day] ?? 0) +
        (t.status === "confirmed" && t.direction === "out" ? t.amount : 0);
    });
  }
  const selectedCategoryName = category
    ? cats.data?.find((c) => c.id === category)?.name || "danh mục"
    : undefined;
  const filteredTotal =
    selectedCategoryName && tx.data
      ? Object.values(dailyTotals).reduce((sum, n) => sum + n, 0)
      : undefined;
  const cat = (t: Transaction) =>
    cats.data?.find((c) => c.id === t.categoryId)?.name || "Khác";
  const bank = (t: Transaction) => {
    const a = accounts.data?.find((a) => a.id === t.bankAccountId);
    return a ? accountLabel(a) : "—";
  };
  const mobile = useDeviceType().mobile;
  const [filters, showFilters] = useState(false);
  const amount = (t: Transaction) =>
    (t.direction === "in" ? "+" : "−") + money(t.amount);
  const txTone = (t: Transaction) => {
    if (t.direction === "in") return { badge: "safe", cls: "tx-in" };
    return {
      badge: t.status === "pending" ? "warning" : "safe",
      cls: "tx-out",
    };
  };
  const action = (t: Transaction) =>
    expenseLocked(t.transactionDate) ? null : t.status === "pending" ? (
      <Button
        onClick={() => {
          if (user) rememberPending(user, { id: t.id, auto: !!t.trackingCode });
          checkPending();
        }}
      >
        Kiểm tra
      </Button>
    ) : isEditableExpense(t.source) ? (
      <Button onClick={() => setEditing(t)}>Sửa</Button>
    ) : t.direction === "out" && t.status === "confirmed" ? (
      <Button onClick={() => setMoving(t)}>Tách nhóm</Button>
    ) : null;
  return (
    <>
      <Card className={mobile ? "pocket-ledger" : "desk-ledger"}>
        {!mobile && (
          <div className="heading">
            <h2>{tx.data ? total + " khoản chi" : "Danh sách khoản chi"}</h2>
            <MonthTotal
              month={month}
              categoryName={selectedCategoryName}
              filteredTotal={filteredTotal}
            />
          </div>
        )}
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            setTerm(search.trim());
            setPage(1);
          }}
        >
          {mobile && <MonthPicker />}
          {(!mobile || filters) && (
            <>
              <input
                aria-label="Từ khóa"
                type="search"
                placeholder="Tìm nội dung hoặc mã GD"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <Button type="submit">Tìm</Button>
            </>
          )}
          <CategorySelect
            categories={cats.data ?? []}
            value={category}
            onChange={(next) => {
              setCategory(next);
              setPage(1);
            }}
            emptyLabel="Mọi danh mục"
            ariaLabel="Lọc danh mục"
            className="ledger-cat-filter"
          />
          {(!mobile || filters) && (
            <select
              aria-label="Lọc trạng thái"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Mọi trạng thái</option>
              {Object.entries(statuses).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          )}
        </form>
        {mobile && (
          <div className="pocket-heading">
            <MonthTotal
              month={month}
              categoryName={selectedCategoryName}
              filteredTotal={filteredTotal}
            />
            <button
              className="pocket-link"
              aria-expanded={filters}
              type="button"
              onClick={() => showFilters(!filters)}
            >
              {filters
                ? "Thu gọn"
                : term || status
                  ? "Đang lọc · Sửa"
                  : "Tìm & lọc"}
            </button>
          </div>
        )}
        {periodLocked(month) && (
          <p className="muted">Tháng đã khóa · Chỉ xem khoản chi</p>
        )}
        <ErrorText error={tx.error || cats.error || accounts.error} />
        {tx.isLoading ? (
          <Empty>Đang tải giao dịch…</Empty>
        ) : (
          !rows.length && <Empty>Chưa có giao dịch phù hợp.</Empty>
        )}
        {mobile ? (
          <MobileTransactions
            rows={rows}
            categories={cats.data ?? []}
            dailyTotals={dailyTotals}
          />
        ) : (
          !!rows.length && (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Giờ",
                      "Danh mục",
                      "Nội dung",

                      "Trạng thái",
                      "Số tiền",
                      "Thao tác",
                    ].map((v) => (
                      <th key={v}>{v}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((t, i) => {
                    const tone = txTone(t);
                    const day = days[i];
                    return (
                      <Fragment key={t.id}>
                        {days[i - 1] !== day && (
                          <tr className="ledger-day-row">
                            <th colSpan={6}>
                              <DayHeading day={day} total={dailyTotals[day]} />
                            </th>
                          </tr>
                        )}
                        <tr className={tone.cls}>
                          <td>
                            {
                              dateTime(t.transactionDate).match(
                                /\d{1,2}:\d{2}/,
                              )?.[0]
                            }
                          </td>
                          <td>{cat(t)}</td>
                          <td>
                            {(t.description !== t.trackingCode &&
                              t.description) ||
                              t.recipientName ||
                              "Khoản chi"}
                            <BankReference tx={t} />
                            <small>
                              {t.bankAccountId
                                ? bank(t)
                                : isEditableExpense(t.source)
                                  ? "Tiền mặt"
                                  : "Chuyển khoản"}
                            </small>
                            {hasReceiptDetails(t.receiptDetails) && (
                              <button
                                type="button"
                                className="receipt-inline-trigger"
                                aria-expanded={expandedId === t.id}
                                onClick={() =>
                                  setExpandedId((cur) =>
                                    cur === t.id ? null : t.id,
                                  )
                                }
                              >
                                {expandedId === t.id
                                  ? `Ẩn chi tiết (${receiptSummaryLabel(t.receiptDetails)})`
                                  : `Xem chi tiết (${receiptSummaryLabel(t.receiptDetails)})`}
                              </button>
                            )}
                          </td>
                          <td>
                            <Badge className={tone.badge}>
                              {t.status === "pending"
                                ? statuses.pending
                                : statuses.confirmed}
                            </Badge>
                          </td>
                          <td className={"tx-amount " + tone.cls}>
                            {amount(t)}
                          </td>
                          <td>{action(t)}</td>
                        </tr>
                        {expandedId === t.id &&
                          hasReceiptDetails(t.receiptDetails) && (
                            <tr className="receipt-detail-row">
                              <td colSpan={6}>
                                <ReceiptDetailsContent
                                  details={t.receiptDetails}
                                />
                              </td>
                            </tr>
                          )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
        {(total > 20 || page > 1) && (
          <div className="pager">
            <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
              Trước
            </Button>{" "}
            Trang {page} / {Math.max(1, Math.ceil(total / 20))}{" "}
            <Button
              disabled={page * 20 >= total}
              onClick={() => setPage(page + 1)}
            >
              Sau
            </Button>
          </div>
        )}
      </Card>
      {editing && <ExpenseForm item={editing} close={() => setEditing(null)} />}
      {moving && (
        <MoveToGroupDialog
          item={moving}
          close={() => setMoving(null)}
          moved={() => setMoving(null)}
        />
      )}
    </>
  );
}
