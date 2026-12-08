import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Badge, Button, Card, Empty, ErrorText } from "../../components/ui";
import { apiClient, useAuth } from "../../lib/api";
import { dataKey, useData, usePeriod } from "../../lib/data";
import { dateKey, dateTime, money } from "../../lib/format";
import {
  accountLabel,
  type Category,
  type Account,
  type Transaction,
} from "../../lib/types";
import { useDeviceType } from "../../hooks/useDeviceType";
import { ExpenseForm } from "./ExpenseForm";
import { checkPending, rememberPending } from "../../hooks/useReturnFromBank";
const statuses = {
  confirmed: "Đã ghi nhận",
  pending: "Chờ xác nhận",
  cancelled: "Đã hủy",
};
export default function ExpensesPage() {
  const month = usePeriod((s) => s.month);
  return <ExpenseList key={month} month={month} />;
}
function ExpenseList({ month }: { month: string }) {
  const [category, setCategory] = useState(""),
    [direction, setDirection] = useState(""),
    [status, setStatus] = useState(""),
    [search, setSearch] = useState(""),
    [term, setTerm] = useState(""),
    [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Transaction | "new" | null>(null);
  const params = new URLSearchParams({
    month,
    page: String(page),
    limit: "20",
  });
  if (category) params.set("categoryId", category);
  if (direction) params.set("direction", direction);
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
  const rows = tx.data?.data || [],
    total = tx.data?.meta?.total || 0;
  const cat = (t: Transaction) =>
    cats.data?.find((c) => c.id === t.categoryId)?.name || "Khác";
  const bank = (t: Transaction) => {
    const a = accounts.data?.find((a) => a.id === t.bankAccountId);
    return a ? accountLabel(a) : "—";
  };
  const mobile = useDeviceType().mobile;
  const amount = (t: Transaction) =>
    (t.direction === "in" ? "+" : "−") + money(t.amount);
  const txTone = (t: Transaction) => {
    if (t.status === "cancelled")
      return { badge: "warning", cls: "tx-cancelled" };
    if (t.direction === "in") return { badge: "safe", cls: "tx-in" };
    return {
      badge: t.status === "pending" ? "warning" : "exceeded",
      cls: "tx-out",
    };
  };
  const action = (t: Transaction) =>
    t.status === "pending" ? (
      <Button
        onClick={() => {
          if (user) rememberPending(user, { id: t.id, auto: !!t.trackingCode });
          checkPending();
        }}
      >
        Kiểm tra
      </Button>
    ) : t.source === "manual" ? (
      <Button onClick={() => setEditing(t)}>Sửa</Button>
    ) : null;
  return (
    <>
      <div className="heading">
        <h1>Chi tiêu & giao dịch</h1>
        <Button className="primary" onClick={() => setEditing("new")}>
          + Ghi thu / chi
        </Button>
      </div>
      <div className="chips">
        <Link to="/budgets">Ngân sách & danh mục</Link>
        <Link to="/banks">Ngân hàng đã nối</Link>
      </div>
      <Card>
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            setTerm(search.trim());
            setPage(1);
          }}
        >
          <input
            aria-label="Từ khóa"
            type="search"
            placeholder="Tìm nội dung giao dịch"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button type="submit">Tìm</Button>
          <select
            aria-label="Lọc danh mục"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Mọi danh mục</option>
            {cats.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Lọc loại giao dịch"
            value={direction}
            onChange={(e) => {
              setDirection(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Tất cả thu & chi</option>
            <option value="out">Tiền ra (Chi tiêu)</option>
            <option value="in">Tiền vào (Thu nhập)</option>
          </select>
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
        </form>
        <ErrorText error={tx.error || cats.error || accounts.error} />
        {tx.isLoading ? (
          <Empty>Đang tải giao dịch…</Empty>
        ) : (
          !rows.length && <Empty>Chưa có giao dịch phù hợp.</Empty>
        )}
        {mobile
          ? rows.map((t, i) => (
              <div key={t.id}>
                {(!i ||
                  dateKey(new Date(t.transactionDate)) !==
                    dateKey(new Date(rows[i - 1].transactionDate))) && (
                  <h3>
                    {dateKey(new Date(t.transactionDate))
                      .split("-")
                      .reverse()
                      .join("/")}
                  </h3>
                )}
                <article className={"tx " + txTone(t).cls}>
                  <div>
                    <strong>{t.description || cat(t)}</strong>
                    <small className="tx-meta">
                      {cat(t)} ·{" "}
                      <Badge className={txTone(t).badge}>
                        {statuses[t.status]}
                      </Badge>
                    </small>
                  </div>
                  <b className={"tx-amount " + txTone(t).cls}>{amount(t)}</b>
                  {action(t)}
                </article>
              </div>
            ))
          : !!rows.length && (
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Ngày giờ",
                        "Danh mục",
                        "Nội dung",
                        "Ngân hàng",
                        "Trạng thái",
                        "Số tiền",
                        "Thao tác",
                      ].map((v) => (
                        <th key={v}>{v}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((t) => {
                      const tone = txTone(t);
                      return (
                        <tr key={t.id} className={tone.cls}>
                          <td>{dateTime(t.transactionDate)}</td>
                          <td>{cat(t)}</td>
                          <td>{t.description}</td>
                          <td>{bank(t)}</td>
                          <td>
                            <Badge className={tone.badge}>
                              {statuses[t.status]}
                            </Badge>
                          </td>
                          <td className={"tx-amount " + tone.cls}>
                            {amount(t)}
                          </td>
                          <td>{action(t)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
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
      </Card>
      {editing && (
        <ExpenseForm
          item={editing === "new" ? undefined : editing}
          close={() => setEditing(null)}
        />
      )}
    </>
  );
}
