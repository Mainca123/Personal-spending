import { Badge, ProgressBar } from "../../components/ui";
import type { Budget } from "../../lib/types";
import { money } from "../../lib/format";
export function BudgetMeter({ budget: b }: { budget: Budget }) {
  return (
    <div className="meter">
      <div className="heading">
        <div className="chips">
          <strong>{b.categoryName || "Ngân sách chung"}</strong>
          {b.autoRenew && <Badge>Tự gia hạn</Badge>}
        </div>
        <Badge className={b.alertLevel}>
          {b.alertLevel === "safe"
            ? "An toàn"
            : b.alertLevel === "warning"
              ? "Sắp vượt"
              : "Vượt " + money(Math.max(0, -b.remainingAmount))}
        </Badge>
      </div>
      <ProgressBar value={b.percentUsed} className={b.alertLevel} />
      <small>
        {money(b.spentAmount)} / {money(b.amountLimit)} ·{" "}
        {Math.round(b.percentUsed)}%
      </small>
    </div>
  );
}
