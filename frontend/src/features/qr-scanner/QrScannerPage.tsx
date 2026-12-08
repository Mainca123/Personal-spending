import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Card, Button, ErrorText, notify } from "../../components/ui";
import { CurrencyInput } from "../../components/ui/CurrencyInput";
import { BudgetMeter } from "../budgets/BudgetMeter";
import { apiClient, useAuth } from "../../lib/api";
import { useData, refreshResources } from "../../lib/data";
import {
  accountLabel,
  type Account,
  type Bank,
  type Budgets,
  type Category,
  type Transaction,
} from "../../lib/types";
import { monthKey } from "../../lib/format";
import { bankDeeplink, sepayReceiveQrUrl } from "../../lib/deeplink";
import type { VietQR } from "../../lib/vietqr";
import {
  checkPending,
  pendingKey,
  rememberPending,
} from "../../hooks/useReturnFromBank";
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
  const [mode, setMode] = useState<"scan" | "receive">("scan");
  const [qr, setQr] = useState<VietQR | null>(null);

  return (
    <>
      <div className="heading">
        <h1>VietQR</h1>
        <div className="chips">
          <Button
            className={mode === "scan" ? "primary" : ""}
            onClick={() => setMode("scan")}
          >
            Quét QR chi tiêu
          </Button>
          <Button
            className={mode === "receive" ? "primary" : ""}
            onClick={() => setMode("receive")}
          >
            Tạo QR nhận tiền
          </Button>
        </div>
      </div>

      {mode === "scan" ? (
        <Card className="qr-card">
          {qr ? (
            <Payment qr={qr} reset={() => setQr(null)} />
          ) : (
            <>
              <h2>Quét mã chuyển khoản</h2>
              <Reader onRead={setQr} />
            </>
          )}
        </Card>
      ) : (
        <ReceiveQrCard />
      )}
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
  // Chỉ ẩn ô nhập số tiền trước khi QR tĩnh có thể điền mã SePay (tránh lỗi mở app nhập sẵn số tiền)
  const willUseSePay = qr.modifiable && Boolean(bank?.sepayEnabled);

  const init = useMutation({
    mutationFn: async () => {
      if (localStorage.getItem(pendingKey(user))) {
        checkPending();
        throw Error("Hãy xử lý giao dịch đang chờ trước khi mở giao dịch mới.");
      }
      const value = willUseSePay ? null : amount ? Number(amount) : null;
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
        qr.recipientName || undefined,
        window.location.href,
      );
      void refreshResources();
      return { url, desc };
    },
    onSuccess: ({ url }) => window.location.assign(url),
  });

  const desc = init.data?.desc ?? qr.description;
  const linkedBanks = accounts.data ?? [];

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
      <p>
        Nội dung chuyển khoản ·{" "}
        <b>
          {desc ||
            (willUseSePay
              ? `${bank?.sepayPrefix || "SEVQR"} CT•••••• (tự sinh khi mở app)`
              : "Trống")}
        </b>
      </p>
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
          <div>
            <p className="muted" style={{ marginBottom: 6 }}>
              Chọn ứng dụng ngân hàng để mở
            </p>
            {linkedBanks.length > 1 ? (
              <div className="chips" style={{ marginBottom: 8 }}>
                {linkedBanks.map((a) => (
                  <Button
                    key={a.id}
                    type="button"
                    className={bank?.id === a.id ? "primary" : ""}
                    onClick={() => setBank(a.id)}
                  >
                    {a.nickname || a.bank.shortName}
                    {a.sepayEnabled ? " · SePay" : ""}
                  </Button>
                ))}
              </div>
            ) : (
              <label>
                Ngân hàng chuyển
                <select
                  value={bank?.id || ""}
                  onChange={(e) => setBank(e.target.value)}
                  required
                >
                  <option value="">Chọn tài khoản</option>
                  {linkedBanks.map((a) => (
                    <option key={a.id} value={a.id}>
                      {accountLabel(a)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {linkedBanks.length === 0 && (
            <Link to="/banks">Nối tài khoản ngân hàng</Link>
          )}
          <p className={"notice " + (qr.modifiable ? "safe" : "warning")}>
            {!qr.modifiable
              ? "QR động hoặc có nội dung cố định. Giữ nguyên nội dung gốc để thanh toán đúng đơn hàng."
              : bank?.sepayEnabled
                ? "QR tĩnh có SePay. Hệ thống tự điền STK + mã SEVQR, bạn chỉ cần nhập số tiền bên app ngân hàng để SePay tự chốt."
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
          {!willUseSePay && (
            <CurrencyInput
              value={amount}
              onChange={setAmount}
              readOnly={qr.amount !== null}
              required={false}
            />
          )}
          {!init.data && (
            <Button className="primary" type="submit" disabled={!bank}>
              Mở app {bank ? bank.bank.shortName : "ngân hàng"} để thanh toán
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

function ReceiveQrCard() {
  const accounts = useData<Account[]>("/banks/accounts");
  const validAccounts = (accounts.data ?? []).filter(
    (a) => a.accountNumber && a.accountNumber.trim().length > 0,
  );
  const [selectedId, setSelectedId] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  const account =
    validAccounts.find((a) => a.id === selectedId) ||
    validAccounts.find((a) => a.sepayEnabled) ||
    validAccounts[0];

  const prefix = account?.sepayEnabled
    ? (account.sepayPrefix || "SEVQR").trim()
    : "";
  const finalDes = [prefix, note.trim()].filter(Boolean).join(" ");
  const qrUrl = account
    ? sepayReceiveQrUrl(
        account.bankCode,
        account.accountNumber,
        amount ? Number(amount) : null,
        finalDes,
      )
    : "";

  return (
    <Card className="qr-card">
      <h2>Tạo mã QR nhận tiền (SePay)</h2>
      {validAccounts.length === 0 ? (
        <div className="stack">
          <p className="muted">
            Để tạo mã QR nhận tiền tự động qua SePay, hãy vào mục Ngân hàng đã
            nối và nhập <b>Số tài khoản</b> cho ngân hàng bạn đã liên kết trên{" "}
            <code>my.sepay.vn</code>.
          </p>
          <Link to="/banks">Đi tới Ngân hàng đã nối →</Link>
        </div>
      ) : (
        <div className="stack">
          {validAccounts.length > 1 && (
            <div className="chips">
              {validAccounts.map((a) => (
                <Button
                  key={a.id}
                  type="button"
                  className={account?.id === a.id ? "primary" : ""}
                  onClick={() => setSelectedId(a.id)}
                >
                  {a.nickname || a.bank.shortName}
                </Button>
              ))}
            </div>
          )}
          <CurrencyInput
            label="Số tiền muốn nhận (tùy chọn)"
            value={amount}
            onChange={setAmount}
            required={false}
          />
          <label>
            Nội dung nhận tiền (tùy chọn)
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: Tien an trua"
              maxLength={80}
            />
          </label>
          {account && (
            <div
              style={{
                display: "grid",
                justifyItems: "center",
                gap: 10,
                padding: 16,
                background: "#fff",
                borderRadius: 14,
                border: "1px solid var(--edge)",
              }}
            >
              <img
                src={qrUrl}
                alt="Mã VietQR nhận tiền"
                style={{ width: 240, maxWidth: "100%", borderRadius: 10 }}
              />
              <p className="muted" style={{ textAlign: "center", margin: 0 }}>
                <b>{account.bank.shortName}</b> · {account.accountNumber}
                {finalDes ? ` · Nội dung: ${finalDes}` : ""}
              </p>
              {account.sepayEnabled && (
                <p className="notice safe" style={{ margin: 0 }}>
                  Đã tự động gắn tiền tố <b>{prefix}</b> — khi có người chuyển
                  vào, SePay sẽ tự ghi nhận khoản thu trên web.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
