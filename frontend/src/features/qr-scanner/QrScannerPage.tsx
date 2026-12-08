import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Card, Button, ErrorText, notify } from "../../components/ui";
import { AmountField } from "../expenses/ExpenseForm";
import { BudgetMeter } from "../budgets/BudgetMeter";
import { apiClient, useAuth } from "../../lib/api";
import { useData, client } from "../../lib/data";
import {
  accountLabel,
  type Account,
  type Bank,
  type Budgets,
  type Category,
  type Transaction,
} from "../../lib/types";
import { monthKey } from "../../lib/format";
import { bankDeeplink } from "../../lib/deeplink";
import type { VietQR } from "../../lib/vietqr";
import {
  checkPending,
  pendingKey,
  rememberPending,
} from "../../hooks/useReturnFromBank";
import { useDeviceType } from "../../hooks/useDeviceType";
import { Reader } from "./Reader";
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    notify("Đã sao chép.");
  } catch {
    notify("Hãy nhấn giữ nội dung để sao chép.");
  }
}
export default function QrScannerPage() {
  const [qr, setQr] = useState<VietQR | null>(null),
    mobile = useDeviceType().mobile;
  return (
    <>
      <h1>Quét VietQR</h1>
      <Card className="qr-card">
        {qr ? (
          <Payment qr={qr} reset={() => setQr(null)} />
        ) : (
          <>
            <h2>Quét mã chuyển khoản</h2>
            <Reader auto={mobile} onRead={setQr} />
          </>
        )}
      </Card>
    </>
  );
}
function Payment({ qr, reset }: { qr: VietQR; reset: () => void }) {
  const user = useAuth((s) => s.session!.user.id);
  const accounts = useData<Account[]>("/banks/accounts"),
    catalog = useData<Bank[]>("/banks/catalog"),
    cats = useData<Category[]>("/categories"),
    budgets = useData<Budgets>("/budgets?month=" + monthKey());
  const [bankId, setBank] = useState(""),
    [category, setCategory] = useState(""),
    [amount, setAmount] = useState(qr.amount ? String(qr.amount) : "");
  const bank =
    accounts.data?.find((a) => a.id === bankId) ||
    accounts.data?.find((a) => a.isDefault) ||
    accounts.data?.[0];
  const budget = budgets.data?.byCategory.find(
    (b) => b.categoryId === category,
  );
  const init = useMutation({
    mutationFn: async () => {
      if (localStorage.getItem(pendingKey(user))) {
        checkPending();
        throw Error("Hãy xử lý giao dịch đang chờ trước khi mở giao dịch mới.");
      }
      const value = amount ? Number(amount) : null;
      const res = await apiClient.post<{
        transaction: Transaction;
        willAutoConfirmBySePay: boolean;
        finalDescription: string;
      }>("/transactions/qr-init", {
        bankAccountId: bank!.id,
        categoryId: category,
        qrType: qr.qrType,
        modifiable: qr.modifiable,
        amount: value ?? undefined,
        originalDescription: qr.description,
        recipientBankBin: qr.bankBin,
        recipientAccount: qr.accountNumber,
        recipientName: qr.recipientName || undefined,
      });
      rememberPending(user, {
        id: res.transaction.id,
        auto: res.willAutoConfirmBySePay,
      });
      const desc = qr.modifiable ? res.finalDescription : qr.description;
      const url = bankDeeplink(
        bank!.bank.appId,
        qr.accountNumber,
        qr.bankBin,
        value,
        desc,
      );
      void client.invalidateQueries();
      return { url, desc };
    },
    onSuccess: ({ url }) => window.location.assign(url),
  });
  const desc = init.data?.desc ?? qr.description;
  return (
    <>
      <div className="heading">
        <h2>{qr.recipientName || "Người nhận"}</h2>
        <Button disabled={init.isPending} onClick={reset}>
          Quét mã khác
        </Button>
      </div>
      <p>
        {catalog.data?.find((b) => b.bin === qr.bankBin)?.shortName ||
          qr.bankBin}{" "}
        · <b>{qr.accountNumber}</b>
      </p>
      <p>Nội dung chuyển khoản · {desc || "Trống"}</p>
      <div className="chips">
        <Button onClick={() => copy(qr.accountNumber)}>Sao chép STK</Button>
        {desc && <Button onClick={() => copy(desc)}>Sao chép nội dung</Button>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          init.mutate();
        }}
      >
        <fieldset disabled={init.isPending || !!init.data}>
          <label>
            Ngân hàng chuyển
            <select
              value={bank?.id || ""}
              onChange={(e) => setBank(e.target.value)}
              required
            >
              <option value="">Chọn tài khoản</option>
              {accounts.data?.map((a) => (
                <option key={a.id} value={a.id}>
                  {accountLabel(a)}
                </option>
              ))}
            </select>
          </label>
          {accounts.data?.length === 0 && (
            <Link to="/banks">Nối tài khoản ngân hàng</Link>
          )}
          <p className={"notice " + (qr.modifiable ? "safe" : "warning")}>
            {!qr.modifiable
              ? "QR động hoặc có nội dung cố định. Giữ nguyên nội dung gốc để thanh toán đúng đơn hàng."
              : bank?.sepayEnabled
                ? "QR tĩnh. Hệ thống có thể gắn mã SEVQR để SePay tự ghi nhận giao dịch."
                : "QR tĩnh. Bạn sẽ xác nhận khoản chi khi trở lại."}
          </p>
          <label>
            Danh mục chi tiêu
            <select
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
          {budget && budget.alertLevel !== "safe" && (
            <BudgetMeter budget={budget} />
          )}
          <AmountField
            value={amount}
            onChange={setAmount}
            readOnly={qr.amount !== null}
            required={false}
          />
          {!init.data && (
            <Button className="primary" type="submit" disabled={!bank}>
              Mở app ngân hàng để thanh toán
            </Button>
          )}
        </fieldset>
        <ErrorText
          error={
            init.error ||
            accounts.error ||
            catalog.error ||
            cats.error ||
            budgets.error
          }
        />
      </form>
      {init.data && (
        <Button onClick={checkPending}>Kiểm tra trạng thái giao dịch</Button>
      )}
    </>
  );
}
