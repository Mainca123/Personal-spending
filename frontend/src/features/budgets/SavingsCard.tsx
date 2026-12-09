import { useState } from "react";
import { Trash2 } from "lucide-react";
import {
  AdaptiveDialog,
  Badge,
  Button,
  Card,
  ErrorText,
  ProgressBar,
} from "../../components/ui";
import { CurrencyInput } from "../../components/ui/CurrencyInput";
import { apiClient } from "../../lib/api";
import { useSavings, useWrite } from "../../lib/data";
import { dateTime, money } from "../../lib/format";
import type { SavingsTarget } from "../../lib/types";

export function SavingsCard({ month }: { month: string }) {
  const { data: savings, error, isLoading } = useSavings(month);
  const [dialog, setDialog] = useState<"target" | "deposit" | null>(null);
  const close = () => setDialog(null);
  const remove = useWrite(
    (id: string) => apiClient.delete("/savings/entries/" + encodeURIComponent(id)),
    undefined,
    ["savings"],
  );
  const entries = [...(savings?.entries ?? [])].sort(
    (a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt),
  );

  return (
    <Card>
      <div className="heading flex-wrap">
        <h2>Tiết kiệm tối thiểu tháng</h2>
        <div className="chips">
          <Button disabled={!savings} onClick={() => setDialog("target")}>
            {savings?.target ? "Sửa mục tiêu" : "Đặt mục tiêu"}
          </Button>
          <Button className="primary" onClick={() => setDialog("deposit")}>
            + Gửi tiết kiệm
          </Button>
        </div>
      </div>
      <ErrorText error={error} />
      {isLoading && <p className="muted">Đang tải tiết kiệm…</p>}
      {savings && (
        <>
          {savings.target ? (
            <div className="meter">
              <div className="heading">
                <span>
                  Đã gửi: <strong>{money(savings.savedAmount)}</strong> / Tối thiểu{" "}
                  {money(savings.target.minAmount)}
                </span>
                <strong>{savings.percentAchieved}%</strong>
              </div>
              <ProgressBar
                value={savings.percentAchieved}
                className={savings.isAchieved ? "safe" : "warning"}
              />
              <div className="chips">
                <Badge className={savings.isAchieved ? "safe" : "warning"}>
                  {savings.isAchieved
                    ? "Đã đạt tối thiểu ✓"
                    : "Còn thiếu " + money(savings.remainingAmount)}
                </Badge>
                {savings.target.autoRenew && <Badge>Tự gia hạn</Badge>}
              </div>
            </div>
          ) : (
            <p className="muted">
              Đặt mức tiết kiệm tối thiểu để theo dõi tiến độ mỗi lần gửi tiền.
            </p>
          )}
          <h3>Khoản gửi trong tháng</h3>
          {entries.length === 0 && <small>Chưa có khoản gửi nào.</small>}
          <ul>
            {entries.map((entry) => (
              <li className="tx" key={entry.id}>
                <div>
                  <strong className="tx-amount tx-in">
                    +{money(entry.amount)}
                  </strong>
                  {entry.note && <span>{entry.note}</span>}
                  <small>
                    <time dateTime={entry.savedAt}>{dateTime(entry.savedAt)}</time>
                  </small>
                </div>
                <Button
                  className="link danger"
                  aria-label={`Xóa khoản gửi ${money(entry.amount)} ngày ${dateTime(entry.savedAt)}`}
                  disabled={remove.isPending}
                  onClick={() => {
                    if (confirm("Xóa khoản gửi " + money(entry.amount) + "?"))
                      remove.mutate(entry.id);
                  }}
                >
                  <Trash2 size={16} />
                </Button>
              </li>
            ))}
          </ul>
          <ErrorText error={remove.error} />
        </>
      )}
      {dialog === "target" && savings && (
        <TargetDialog month={month} target={savings.target} close={close} />
      )}
      {dialog === "deposit" && <DepositDialog month={month} close={close} />}
    </Card>
  );
}

type DialogProps = { month: string; close: () => void };

function TargetDialog({
  month,
  target,
  close,
}: DialogProps & { target: SavingsTarget | null }) {
  const [amount, setAmount] = useState(target ? String(target.minAmount) : "");
  const save = useWrite(
    (autoRenew: boolean) =>
      apiClient.put("/savings/target", { month, minAmount: Number(amount), autoRenew }),
    close,
    ["savings"],
  );
  const remove = useWrite(
    () => apiClient.delete("/savings/target?month=" + month),
    close,
    ["savings"],
  );
  const busy = save.isPending || remove.isPending;
  return (
    <AdaptiveDialog
      title={(target ? "Sửa" : "Đặt") + " mục tiêu tiết kiệm tối thiểu"}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(new FormData(event.currentTarget).has("autoRenew"));
        }}
      >
        <CurrencyInput
          label="Mức tiết kiệm tối thiểu (đ)"
          value={amount}
          onChange={setAmount}
        />
        <label className="check">
          <input type="checkbox" name="autoRenew" defaultChecked={target?.autoRenew ?? true} />
          Tự gia hạn hàng tháng
        </label>
        <ErrorText error={save.error || remove.error} />
        <Button type="submit" className="primary" disabled={busy}>
          Lưu mục tiêu
        </Button>
        {target && (
          <Button
            className="danger"
            disabled={busy}
            onClick={() => {
              if (confirm("Xóa mục tiêu tiết kiệm của tháng này?")) remove.mutate();
            }}
          >
            Xóa mục tiêu
          </Button>
        )}
      </form>
    </AdaptiveDialog>
  );
}

function DepositDialog({ month, close }: DialogProps) {
  const [amount, setAmount] = useState("");
  const save = useWrite(
    (note: string) =>
      apiClient.post("/savings/entries", { month, amount: Number(amount), note }),
    close,
    ["savings"],
  );
  return (
    <AdaptiveDialog
      title="Ghi khoản gửi tiết kiệm"
      onClose={() => {
        if (!save.isPending) close();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          save.mutate(String(fields.get("note") ?? "").trim());
        }}
      >
        <CurrencyInput value={amount} onChange={setAmount} quick />
        <label>
          Ghi chú
          <input name="note" placeholder="Ví dụ: Gửi sổ tiết kiệm tháng này" />
        </label>
        <ErrorText error={save.error} />
        <Button type="submit" className="primary" disabled={save.isPending}>
          Lưu khoản gửi
        </Button>
      </form>
    </AdaptiveDialog>
  );
}
