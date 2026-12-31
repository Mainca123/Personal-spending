import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Card, Button, ErrorText, notify } from "../../components/ui";
import { CurrencyInput } from "../../components/ui/CurrencyInput";
import { CategorySelect } from "../../components/ui/CategorySelect";
import { BudgetMeter } from "../budgets/BudgetMeter";
import { apiClient, useAuth } from "../../lib/api";
import { useData, refreshResources } from "../../lib/data";
import {
  type Account,
  type Budgets,
  type Category,
  type Transaction,
} from "../../lib/types";
import {
  defaultGroupPeriod,
  GroupAssignToggle,
  saveQrGroupTarget,
  type GroupAssignValue,
} from "../groups/GroupAssignToggle";
import { monthKey, money } from "../../lib/format";
import { bankDeeplink } from "../../lib/deeplink";
import type { VietQR } from "../../lib/vietqr";
import {
  checkPending,
  pendingKey,
  rememberPending,
} from "../../hooks/useReturnFromBank";
import { ArrowUpRight, Check, Copy, ScanLine } from "lucide-react";
import { BankLogo } from "../../components/BankLogo";
import { bankNames } from "../../lib/bankNames";
import "./payment.css";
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
  const [qr, setQr] = useState<VietQR | null>(null);

  return (
    <>
      <h1>Quét VietQR</h1>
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
    </>
  );
}

function Payment({ qr, reset }: { qr: VietQR; reset: () => void }) {
  const user = useAuth((s) => s.session!.user.id);
  const accounts = useData<Account[]>("/banks/accounts"),
    cats = useData<Category[]>("/categories"),
    budgets = useData<Budgets>("/budgets?month=" + monthKey());
  const lastBank = "qrBank:" + user;
  const [bankId, setBank] = useState(
      () => localStorage.getItem(lastBank) || "",
    ),
    [category, setCategory] = useState(""),
    [note, setNote] = useState(""),
    [amount, setAmount] = useState("");
  const [groupAssign, setGroupAssign] = useState<GroupAssignValue>(() => ({
    enabled: false,
    groupId: "",
    groupName: "",
    period: defaultGroupPeriod(),
    splitMemberIds: [],
  }));
  const [groupReady, setGroupReady] = useState(true);
  const linked = accounts.data ?? [];
  const bank =
    linked.find((a) => a.id === bankId) ??
    linked.find((a) => a.isDefault) ??
    linked[0];
  const budget = budgets.data?.byCategory.find(
    (b) => b.categoryId === category,
  );
  const recipient = bankNames[qr.bankBin] || "BIN " + qr.bankBin;
  const value = qr.modifiable ? null : (qr.amount ?? Number(amount));

  const init = useMutation({
    mutationFn: async () => {
      if (!bank || !note.trim() || !category)
        throw Error("Hãy điền đủ thông tin khoản chi.");
      if (localStorage.getItem(pendingKey(user))) {
        checkPending();
        throw Error("Hãy xử lý giao dịch đang chờ trước khi mở giao dịch mới.");
      }
      const res = await apiClient.post<{
        transaction: Transaction;
        willAutoConfirmBySePay: boolean;
        finalDescription: string;
      }>("/transactions/qr-init", {
        bankAccountId: bank.id,
        categoryId: category,
        qrType: qr.qrType,
        modifiable: qr.modifiable,
        amount: value ?? undefined,
        description: note.trim(),
        originalDescription: qr.description,
        recipientBankBin: qr.bankBin,
        recipientAccount: qr.accountNumber,
        recipientName: qr.recipientName.trim() || undefined,
      });
      if (groupAssign.enabled) {
        if (!groupAssign.groupId || !groupAssign.splitMemberIds.length) {
          throw Error("Hãy chọn nhóm và người cùng chịu khoản chi.");
        }
        saveQrGroupTarget(res.transaction.id, {
          groupId: groupAssign.groupId,
          groupName: groupAssign.groupName,
          period: groupAssign.period,
          splitMemberIds: groupAssign.splitMemberIds,
          content: note.trim().slice(0, 200),
        });
      }
      rememberPending(user, {
        id: res.transaction.id,
        auto: res.willAutoConfirmBySePay,
      });
      localStorage.setItem(lastBank, bank.id);
      void refreshResources();
      return bankDeeplink(
        bank.bank.appId,
        qr.accountNumber,
        qr.bankBin,
        value,
        qr.modifiable ? res.finalDescription : qr.description,
        qr.recipientName || undefined,
        window.location.origin + window.location.pathname,
      );
    },
    onSuccess: (url) => window.location.assign(url),
  });

  return (
    <>
      <section className="qr-recipient">
        <div className="qr-heading">
          <h2>Người nhận</h2>
          <button type="button" disabled={init.isPending} onClick={reset}>
            <ScanLine size={17} /> Quét lại
          </button>
        </div>
        <div className="qr-destination">
          <BankLogo bin={qr.bankBin} size={42} />
          <div>
            <strong>{qr.recipientName.trim() || recipient}</strong>
            {qr.recipientName.trim() && <small>{recipient}</small>}
            <span>{qr.accountNumber}</span>
          </div>
          <button
            type="button"
            aria-label="Sao chép số tài khoản"
            onClick={() => copy(qr.accountNumber)}
          >
            <Copy size={18} />
          </button>
        </div>
        {!qr.recipientName.trim() && (
          <small>Kiểm tra tên người nhận trong ứng dụng ngân hàng.</small>
        )}
      </section>
      <form
        className="qr-payment"
        onSubmit={(e) => {
          e.preventDefault();
          if (!init.isPending && !init.data) init.mutate();
        }}
      >
        <fieldset disabled={init.isPending || !!init.data}>
          {qr.modifiable ? (
            <div className="qr-value">
              <span>Số tiền</span>
              <strong>Nhập tại ngân hàng</strong>
              {qr.amount !== null && (
                <small>Số tiền trên QR · {money(qr.amount)}</small>
              )}
            </div>
          ) : qr.amount !== null ? (
            <div className="qr-value">
              <span>Số tiền trên QR</span>
              <strong>{money(qr.amount)}</strong>
            </div>
          ) : (
            <CurrencyInput value={amount} onChange={setAmount} />
          )}
          <label>
            <span>
              Nội dung khoản chi <b aria-hidden="true">*</b>
            </span>
            <input
              required
              maxLength={500}
              placeholder="Ví dụ: Cơm trưa với đồng nghiệp"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <div className="field-group">
            <span className="field-label">
              Danh mục <b aria-hidden="true">*</b>
            </span>
            <CategorySelect
              categories={cats.data ?? []}
              value={category}
              onChange={setCategory}
              placeholder="Chọn danh mục"
              required
              ariaLabel="Danh mục chi"
            />
          </div>
          {budget && budget.alertLevel !== "safe" && (
            <BudgetMeter budget={budget} />
          )}
          <GroupAssignToggle
            month={monthKey()}
            value={groupAssign}
            onChange={setGroupAssign}
            onReadyChange={setGroupReady}
            disabled={init.isPending || !!init.data}
          />
          {accounts.isLoading && <small>Đang tải ngân hàng…</small>}
          {accounts.data?.length === 0 && (
            <Link to="/banks">+ Nối tài khoản ngân hàng</Link>
          )}
          {bank && (
            <div role="group" aria-label="Chuyển từ" className="qr-sources">
              <strong>Chuyển từ</strong>
              <div className="qr-options">
                {linked.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={bank.id === a.id}
                    onClick={() => setBank(a.id)}
                  >
                    <BankLogo bin={a.bank.bin} size={28} />
                    <span>
                      {a.bank.shortName}
                      {(a.nickname || a.accountNumber) && (
                        <small>
                          {[
                            a.nickname,
                            a.accountNumber && "••" + a.accountNumber.slice(-4),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      )}
                    </span>
                    {a.id === bank.id && <Check size={15} strokeWidth={3} />}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!init.data && (
            <Button
              className="primary"
              type="submit"
              disabled={
                !bank ||
                !category ||
                !note.trim() ||
                (value !== null && value < 1) ||
                (groupAssign.enabled &&
                  (!groupAssign.groupId ||
                    !groupAssign.splitMemberIds.length ||
                    !groupReady))
              }
            >
              {init.isPending
                ? "Đang mở…"
                : "Mở " + (bank?.bank.shortName ?? "ngân hàng")}
              <ArrowUpRight size={18} />
            </Button>
          )}
        </fieldset>
        <ErrorText
          error={init.error || accounts.error || cats.error || budgets.error}
        />
      </form>
      {init.data && <Button onClick={checkPending}>Kiểm tra giao dịch</Button>}
    </>
  );
}
