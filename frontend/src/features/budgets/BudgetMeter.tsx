import { Badge, ProgressBar } from "../../components/ui";
import type { Budget } from "../../lib/types";
import { money } from "../../lib/format";
export function BudgetMeter({ budget: b }: { budget: Budget }) {
  const minimum = b.budgetType === "min";
  // A write may return the saved limit before the monthly totals arrive.
  if (b.percentUsed == null) {
    return (
      <div className="meter">
        <strong>{b.categoryName || "Ngân sách chung"}</strong>
        <small>{minimum ? "Tối thiểu " : "Hạn mức "}{money(b.amountLimit)}</small>
      </div>
    );
  }
  const reached = b.spentAmount >= b.amountLimit;
  const exceeded = !minimum && b.spentAmount > b.amountLimit;
  const level = minimum ? (reached ? "safe" : "warning") : b.alertLevel;
  let status;
  let detail;
  if (minimum) {
    status = reached ? "Đã đạt tối thiểu ✓" : null;
    detail = reached
      ? `Đã đạt ${money(b.spentAmount)} / ${money(b.amountLimit)} (100%+)`
      : `Đã đạt ${money(b.spentAmount)} / Tối thiểu ${money(b.amountLimit)} · Còn thiếu ${money(b.remainingAmount)}`;
  } else {
    status = exceeded
      ? "Vượt " + money(b.spentAmount - b.amountLimit)
      : b.spentAmount === b.amountLimit
        ? "Chạm hạn mức"
        : b.alertLevel === "warning"
          ? "Sắp vượt"
          : "An toàn";
    detail = `${money(b.spentAmount)} / ${money(b.amountLimit)} · ${Math.round(b.percentUsed)}%`;
  }
  return (
    <div className="meter">
      <div className="heading">
        <div className="chips">
          <strong>{b.categoryName || "Ngân sách chung"}</strong>
          {minimum && <Badge>Tối thiểu</Badge>}
          {b.autoRenew && <Badge>Tự gia hạn</Badge>}
        </div>
        {status && <Badge className={level}>{status}</Badge>}
      </div>
      <ProgressBar value={b.percentUsed} className={level} />
      <small>{detail}</small>
    </div>
  );
}
