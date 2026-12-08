import { useState } from "react";
import { checkPending, useReturnFromBank } from "../../hooks/useReturnFromBank";
import { CurrencyInput } from "../../components/ui/CurrencyInput";
import { AdaptiveDialog, Button, ErrorText, notify } from "../../components/ui";
import { apiClient, ApiError } from "../../lib/api";
import { useData, useWrite } from "../../lib/data";
import type { Category, Transaction } from "../../lib/types";
export function ReturnDialog({ user }: { user: string }) {
  const { transaction, finish, error, dismiss } = useReturnFromBank(user);
  if (error)
    return (
      <div className="notice warning" role="alert">
        {error} <Button onClick={checkPending}>Kiểm tra lại</Button>
      </div>
    );
  return transaction ? (
    <Confirm
      key={transaction.id}
      tx={transaction}
      finish={() => finish(transaction.id)}
      close={dismiss}
    />
  ) : null;
}
function Confirm({
  tx,
  finish,
  close,
}: {
  tx: Transaction;
  finish: () => void;
  close: () => void;
}) {
  const cats = useData<Category[]>("/categories");
  const [amount, setAmount] = useState(tx.amount ? String(tx.amount) : ""),
    [category, setCategory] = useState(tx.categoryId || "");
  const save = useWrite(async (action: "confirm" | "cancel") => {
    try {
      await apiClient.patch(
        "/transactions/" + tx.id + "/" + action,
        action === "confirm"
          ? { amount: Number(amount), categoryId: category || undefined }
          : undefined,
      );
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) checkPending();
      throw e;
    }
    notify(
      action === "confirm" ? "Đã ghi nhận khoản chi." : "Đã hủy giao dịch.",
    );
  }, finish);
  return (
    <AdaptiveDialog
      title="Xác nhận giao dịch"
      onClose={() => {
        if (!save.isPending) close();
      }}
    >
      <p>
        {tx.recipientName} · {tx.recipientAccount}
      </p>
      <p>{tx.description}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate("confirm");
        }}
      >
        <CurrencyInput value={amount} onChange={setAmount} />
        <label>
          Danh mục
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Chưa phân loại</option>
            {cats.data?.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <ErrorText error={save.error || cats.error} />
        <Button type="submit" className="primary" disabled={save.isPending}>
          Xác nhận đã chuyển khoản
        </Button>
        <Button disabled={save.isPending} onClick={() => save.mutate("cancel")}>
          Tôi chưa chuyển / Hủy
        </Button>
      </form>
    </AdaptiveDialog>
  );
}
