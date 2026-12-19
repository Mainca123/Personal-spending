import { useState } from "react";
import { Link } from "react-router-dom";
import { CategoryMark } from "../../components/CategoryMark";
import { useDeviceType } from "../../hooks/useDeviceType";
import { usePeriod } from "../../lib/data";
import { monthKey, firstOpenMonth } from "../../lib/format";
import { AdaptiveDialog, Button, ErrorText } from "../../components/ui";
import { CurrencyInput } from "../../components/ui/CurrencyInput";
import { TimeWheelPicker } from "../../components/ui/TimeWheelPicker";
import { transactionResources, useData, useWrite } from "../../lib/data";
import { apiClient, useAuth } from "../../lib/api";
import { updateExpenseLists } from "./cache";
import { inputDate } from "../../lib/format";
import {
  accountLabel,
  type Category,
  type Account,
  type Transaction,
} from "../../lib/types";
export function ExpenseForm({
  item,
  close,
}: {
  item?: Transaction;
  close: () => void;
}) {
  const cats = useData<Category[]>("/categories"),
    banks = useData<Account[]>("/banks/accounts");
  const [amount, setAmount] = useState(item ? String(item.amount) : "");
  const { mobile } = useDeviceType();
  const [category, setCategory] = useState(item?.categoryId ?? "");
  const user = useAuth((s) => s.session?.user.id);
  const initialLocal = inputDate(
    item ? new Date(item.transactionDate) : new Date(),
  );
  const [initialDate, initialTime] = initialLocal.split("T");
  const [initialHour, initialMinute] = initialTime.split(":");
  const [hour, setHour] = useState(initialHour);
  const [minute, setMinute] = useState(initialMinute);
  const save = useWrite(
    (f: FormData) => {
      const datePart = String(f.get("datePart"));
      const timePart = f.get("timePart") ?? hour + ":" + minute;
      const body = {
        amount: Number(amount),
        direction: "out" as const,
        categoryId: f.get("categoryId"),
        bankAccountId: f.get("bankAccountId") || (item ? null : undefined),
        description: f.get("description"),
        transactionDate: new Date(`${datePart}T${timePart}`).toISOString(),
      };
      return item
        ? apiClient.patch<Transaction>("/transactions/" + item.id, body)
        : apiClient.post<Transaction>("/transactions", body);
    },
    close,
    transactionResources,
    (saved) => {
      if (user && saved?.id && saved.transactionDate) {
        updateExpenseLists(user, item, saved);
        usePeriod.setState({
          month: monthKey(new Date(saved.transactionDate)),
        });
      }
    },
  );
  const remove = useWrite(
    () => apiClient.delete("/transactions/" + item!.id),
    close,
    transactionResources,
    () => {
      if (user && item) updateExpenseLists(user, item);
    },
  );
  const busy = save.isPending || remove.isPending;
  return (
    <AdaptiveDialog
      title={item ? "Sửa khoản chi" : "Ghi khoản chi"}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form
        className="expense-entry"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(new FormData(e.currentTarget));
        }}
      >
        <div className={mobile ? "pocket-fields" : "contents"}>
          <CurrencyInput
            autoFocus={!mobile}
            value={amount}
            onChange={setAmount}
            quick
          />
          {mobile ? (
            <fieldset className="pocket-categories">
              <legend>Danh mục chi</legend>
              {cats.data?.map((c) => (
                <label key={c.id}>
                  <input
                    type="radio"
                    name="categoryId"
                    value={c.id}
                    checked={category === c.id}
                    onChange={() => setCategory(c.id)}
                    required
                  />
                  <CategoryMark category={c} />
                  <span>{c.name}</span>
                </label>
              ))}
              {cats.isLoading && <small>Đang tải…</small>}
              {cats.isError && (
                <button
                  type="button"
                  className="btn col-span-full"
                  onClick={() => cats.refetch()}
                >
                  Thử tải lại danh mục
                </button>
              )}
              {cats.data?.length === 0 && (
                <Link
                  className="btn col-span-full"
                  to="/budgets?tab=categories"
                  onClick={close}
                >
                  Tạo danh mục chi đầu tiên
                </Link>
              )}
            </fieldset>
          ) : cats.data?.length === 0 ? (
            <Link className="btn" to="/budgets?tab=categories" onClick={close}>
              Tạo danh mục chi đầu tiên
            </Link>
          ) : (
            <label>
              Danh mục
              <select
                name="categoryId"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                required
              >
                <option value="">Chọn danh mục</option>
                {cats.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Nguồn thanh toán
            <select
              name="bankAccountId"
              defaultValue={item?.bankAccountId || ""}
            >
              <option value="">Tiền mặt</option>
              {banks.data?.map((a) => (
                <option key={a.id} value={a.id}>
                  {accountLabel(a)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Ghi chú
            <input
              name="description"
              placeholder="Ví dụ: Cơm trưa"
              defaultValue={item?.description}
              maxLength={500}
            />
          </label>
          <div className="field-group">
            <span className="field-label">
              {mobile ? "Ngày giờ (24h)" : "Ngày và giờ chi"}
            </span>
            <div className="tw-row">
              <input
                name="datePart"
                aria-label="Ngày chi"
                min={firstOpenMonth() + "-01"}
                type="date"
                required
                defaultValue={initialDate}
                className="tw-date"
              />
              {mobile ? (
                <TimeWheelPicker
                  hour={hour}
                  minute={minute}
                  onChange={(h, m) => {
                    setHour(h);
                    setMinute(m);
                  }}
                />
              ) : (
                <input
                  type="time"
                  required
                  aria-label="Giờ chi"
                  name="timePart"
                  defaultValue={initialTime}
                />
              )}
            </div>
          </div>
          <ErrorText
            error={save.error || remove.error || cats.error || banks.error}
          />
        </div>
        <Button className="primary" type="submit" disabled={busy || !category}>
          Lưu khoản chi
        </Button>
        {item && (
          <Button
            className="danger"
            disabled={busy}
            onClick={() => {
              if (confirm("Xóa khoản chi này?")) remove.mutate();
            }}
          >
            Xóa khoản chi
          </Button>
        )}
      </form>
    </AdaptiveDialog>
  );
}
