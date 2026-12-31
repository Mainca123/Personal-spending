import { useState } from "react";
import { BankLogo } from "../../components/BankLogo";
import {
  AdaptiveDialog,
  Badge,
  Button,
  Card,
  Empty,
  ErrorText,
} from "../../components/ui";
import { apiClient } from "../../lib/api";
import { client, upsertById, useData, useDataKey, useWrite } from "../../lib/data";
import type { Account, Bank } from "../../lib/types";
export default function BanksPage() {
  const accounts = useData<Account[]>("/banks/accounts"),
    catalog = useData<Bank[]>("/banks/catalog");
  const [editing, setEditing] = useState<Account | "new" | null>(null);
  return (
    <>
      <div className="heading">
        <h1>Ngân hàng đã nối</h1>
        <Button className="primary" onClick={() => setEditing("new")}>
          + Nối ngân hàng
        </Button>
      </div>
      <ErrorText error={accounts.error || catalog.error} />
      {accounts.isLoading && <p>Đang tải tài khoản…</p>}
      {accounts.data?.length === 0 && (
        <Empty>Chưa nối tài khoản ngân hàng.</Empty>
      )}
      <div className="columns">
        {accounts.data?.map((a) => (
          <Card key={a.id}>
            <div className="heading">
              <BankLogo bin={a.bank.bin} />
              {a.isDefault && <Badge>Mặc định</Badge>}
            </div>
            <h2>{a.nickname || a.bank.shortName}</h2>
            {(a.nickname || a.accountNumber) && (
              <p>
                {[a.nickname && a.bank.shortName, a.accountNumber]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            {a.accountHolder && <p className="muted">{a.accountHolder}</p>}
            <div className="heading">
              <Badge>SePay {a.sepayEnabled ? "bật" : "tắt"}</Badge>
              <Button onClick={() => setEditing(a)}>Quản lý</Button>
            </div>
          </Card>
        ))}
      </div>
      {editing && (
        <AccountForm
          account={editing === "new" ? undefined : editing}
          catalog={catalog.data || []}
          close={() => setEditing(null)}
        />
      )}
    </>
  );
}
function AccountForm({
  account,
  catalog,
  close,
}: {
  account?: Account;
  catalog: Bank[];
  close: () => void;
}) {
  const [code, setCode] = useState(account?.bankCode || "");
  const bank = catalog.find((b) => b.code === code);
  const accountsKey = useDataKey("/banks/accounts");
  const save = useWrite(
    (f: FormData) => {
      const editableFields = {
        nickname: String(f.get("nickname") || "").trim() || null,
        sepayEnabled: f.has("sepay"),
        isDefault: f.has("default"),
      };
      return account
        ? apiClient.patch<Account>("/banks/accounts/" + account.id, editableFields)
        : apiClient.post<Account>("/banks/accounts", {
            bankCode: code,
            accountNumber: String(f.get("number") ?? "").trim(),
            accountHolder: String(f.get("holder") ?? "").trim(),
            ...editableFields,
          });
    },
    close,
    ["banks"],
    (saved) => {
      if (!saved?.id) return;
      const linkedBank = saved.bank ?? catalog.find((b) => b.code === saved.bankCode);
      if (!linkedBank) return;
      client.setQueryData<Account[]>(accountsKey, (rows = []) => {
        const accounts = saved.isDefault
          ? rows.map((row) => row.isDefault ? { ...row, isDefault: false } : row)
          : rows;
        return upsertById(accounts, { ...saved, bank: linkedBank });
      });
    },
  );
  const remove = useWrite(
    () => apiClient.delete("/banks/accounts/" + account!.id),
    close,
    ["banks"],
    () => client.setQueryData<Account[]>(accountsKey, (rows) =>
      rows?.filter((a) => a.id !== account!.id),
    ),
  );
  const busy = save.isPending || remove.isPending;
  return (
    <AdaptiveDialog
      title={account ? "Quản lý tài khoản" : "Nối ngân hàng"}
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
        <label>
          Ngân hàng
          <select
            value={code}
            required
            disabled={Boolean(account)}
            onChange={(e) => setCode(e.target.value)}
          >
            <option value="">Chọn ngân hàng</option>
            {catalog.map((b) => (
              <option value={b.code} key={b.code}>
                {b.shortName} · {b.code}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tên gợi nhớ
          <input
            name="nickname"
            maxLength={80}
            defaultValue={account?.nickname}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            name="default"
            defaultChecked={account?.isDefault}
          />{" "}
          Tài khoản mặc định
        </label>
        <label className="check">
          <input
            type="checkbox"
            name="sepay"
            role="switch"
            defaultChecked={account?.sepayEnabled}
          />{" "}
          Bật SePay Webhook
        </label>
        <details className="bank-options">
          <summary>
            Thông tin tùy chọn (chỉ cần nếu dùng SePay đối soát)
          </summary>
          <label>
            Số tài khoản
            <input
              name="number"
              inputMode="numeric"
              maxLength={40}
              defaultValue={account?.accountNumber}
            />
          </label>
          <label>
            Tên chủ tài khoản
            <input
              name="holder"
              maxLength={120}
              defaultValue={account?.accountHolder}
            />
          </label>
        </details>
        {bank?.requiresSevqr && (
          <p className="notice warning">
            {bank.shortName} yêu cầu tiền tố SEVQR. Hệ thống chỉ tự gắn với QR
            tĩnh có nội dung trống.
          </p>
        )}
        <ErrorText error={save.error || remove.error} />
        <Button type="submit" className="primary" disabled={busy}>
          Lưu tài khoản
        </Button>
        {account && (
          <Button
            className="danger"
            disabled={busy}
            onClick={() => {
              if (confirm("Gỡ tài khoản ngân hàng này?")) remove.mutate();
            }}
          >
            Gỡ tài khoản
          </Button>
        )}
      </form>
    </AdaptiveDialog>
  );
}
