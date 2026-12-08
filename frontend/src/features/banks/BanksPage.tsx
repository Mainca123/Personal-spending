import { useState } from "react";
import { Landmark } from "lucide-react";
import {
  AdaptiveDialog,
  Badge,
  Button,
  Card,
  Empty,
  ErrorText,
} from "../../components/ui";
import { apiClient } from "../../lib/api";
import { useData, useWrite } from "../../lib/data";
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
              <Landmark />
              {a.isDefault && <Badge>Mặc định</Badge>}
            </div>
            <h2>{a.nickname || a.bank.shortName}</h2>
            <p>
              {a.bank.shortName} · {a.accountNumber}
            </p>
            <p className="muted">{a.accountHolder}</p>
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
  const [search, setSearch] = useState(""),
    [code, setCode] = useState(account?.bankCode || "");
  const options = catalog.filter((b) =>
    (b.code + " " + b.shortName + " " + b.fullName)
      .toLocaleLowerCase("vi")
      .includes(search.toLocaleLowerCase("vi")),
  );
  const bank = account?.bank || catalog.find((b) => b.code === code);
  const save = useWrite((f: FormData) => {
    const settings = {
      nickname: String(f.get("nickname") || "").trim() || null,
      sepayEnabled: f.has("sepay"),
      isDefault: f.has("default"),
    };
    return account
      ? apiClient.patch("/banks/accounts/" + account.id, settings)
      : apiClient.post("/banks/accounts", {
          ...settings,
          bankCode: code,
          accountHolder: f.get("holder"),
          accountNumber: f.get("number"),
        });
  }, close);
  const remove = useWrite(
    () => apiClient.delete("/banks/accounts/" + account!.id),
    close,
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
        {account ? (
          <strong>
            {account.bank.shortName} · {account.accountNumber}
          </strong>
        ) : (
          <>
            <label>
              Tìm ngân hàng
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCode("");
                }}
                placeholder="Tên hoặc mã ngân hàng"
              />
            </label>
            <label>
              Ngân hàng
              <select
                value={code}
                required
                onChange={(e) => setCode(e.target.value)}
              >
                <option value="">Chọn ngân hàng</option>
                {options.map((b) => (
                  <option value={b.code} key={b.code}>
                    {b.shortName} · {b.code}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Số tài khoản
              <input
                name="number"
                inputMode="numeric"
                maxLength={40}
                required
              />
            </label>
            <label>
              Tên chủ tài khoản
              <input name="holder" maxLength={120} required />
            </label>
          </>
        )}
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
