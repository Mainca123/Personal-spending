import { useState } from "react";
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
  const user = useAuth((s) => s.session?.user.id);
  const initialLocal = inputDate(item ? new Date(item.transactionDate) : new Date());
  const [initialDate, initialTime] = initialLocal.split("T");
  const [initialHour, initialMinute] = initialTime.split(":");
  const [hour, setHour] = useState(initialHour);
  const [minute, setMinute] = useState(initialMinute);
  const save = useWrite((f: FormData) => {
    const datePart = String(f.get("datePart"));
    const body = {
      amount: Number(amount),
      direction: "out" as const,
      categoryId: f.get("categoryId"),
      bankAccountId: f.get("bankAccountId") || (item ? null : undefined),
      description: f.get("description"),
      transactionDate: new Date(`${datePart}T${hour}:${minute}`).toISOString(),
    };
    return item
      ? apiClient.patch<Transaction>("/transactions/" + item.id, body)
      : apiClient.post<Transaction>("/transactions", body);
  }, close, transactionResources, (saved) => {
    if (user && saved?.id && saved.transactionDate) updateExpenseLists(user, item, saved);
  });
  const remove = useWrite(
    () => apiClient.delete("/transactions/" + item!.id),
    close,
    transactionResources,
    () => { if (user && item) updateExpenseLists(user, item); },
  );
  const busy = save.isPending || remove.isPending;
  return (
    <AdaptiveDialog
      title={item ? "Sửa khoản chi" : "Ghi chi tiêu"}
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
        <CurrencyInput value={amount} onChange={setAmount} quick />
        <label>
          Danh mục
          <select
            name="categoryId"
            defaultValue={item?.categoryId || ""}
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
        <label>
          Ngân hàng
          <select name="bankAccountId" defaultValue={item?.bankAccountId || ""}>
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
            defaultValue={item?.description}
            maxLength={500}
          />
        </label>
        <div className="field-group">
          <span className="field-label">Ngày giờ (24h)</span>
          <div className="tw-row">
            <input
              name="datePart"
              type="date"
              required
              defaultValue={initialDate}
              className="tw-date"
            />
            <TimeWheelPicker
              hour={hour}
              minute={minute}
              onChange={(h, m) => {
                setHour(h);
                setMinute(m);
              }}
            />
          </div>
        </div>
        <ErrorText
          error={save.error || remove.error || cats.error || banks.error}
        />
        <Button className="primary" type="submit" disabled={busy}>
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
