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
      finish={finish}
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
  finish: (result: Transaction) => void;
  close: () => void;
}) {
  const cats = useData<Category[]>("/categories");
  const [amount, setAmount] = useState(tx.amount ? String(tx.amount) : ""),
    [reference, setReference] = useState(""),
    [category, setCategory] = useState(tx.categoryId || "");
  const save = useWrite(
    async (action: "confirm" | "cancel") => {
      try {
        const result = await apiClient.patch<Transaction>(
          "/transactions/" + tx.id + "/" + action,
          action === "confirm"
            ? {
                amount: Number(amount),
                categoryId: category || undefined,
                referenceCode: reference.trim() || undefined,
              }
            : undefined,
        );
        notify(
          action === "confirm" ? "Đã ghi nhận khoản chi." : "Đã hủy giao dịch.",
        );
        return result;
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) checkPending();
        throw e;
      }
    },
    undefined,
    undefined,
    finish,
  );
  return (
    <AdaptiveDialog
      title="Xác nhận giao dịch"
      onClose={() => {
        if (!save.isPending) close();
      }}
    >
      <p>
        {[tx.recipientName, tx.recipientAccount].filter(Boolean).join(" · ")}
      </p>
      <p>{tx.description !== tx.trackingCode && tx.description}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate("confirm");
        }}
      >
        <CurrencyInput value={amount} onChange={setAmount} />
        <label>
          Mã giao dịch ngân hàng (nếu có)
          <input
            autoComplete="off"
            maxLength={80}
            placeholder="Mã trên biên lai"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
        </label>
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
