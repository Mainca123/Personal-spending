import { Link } from "react-router-dom";
import { money } from "../../lib/format";
import type { Budget } from "../../lib/types";

const vietnamDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function BudgetReminder({
  month,
  budgets,
  showLink = false,
}: {
  month: string;
  budgets: Budget[];
  showLink?: boolean;
}) {
  const today = vietnamDate.format(new Date());
  if (month !== today.slice(0, 7)) return null;

  const [year, monthNumber, day] = today.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const isStartOfMonth = day <= 5;
  const isEndOfMonth = daysInMonth - day <= 5;
  if (!isStartOfMonth && !isEndOfMonth) return null;

  let message;
  if (budgets.length === 0) {
    message = isStartOfMonth
      ? "Đầu tháng mới rồi! Bạn chưa đặt ngân sách cho tháng này."
      : "Sắp hết tháng nhưng bạn vẫn chưa đặt ngân sách cho tháng này.";
  } else {
    const unmet = budgets.filter(
      (b) => b.budgetType === "min" && b.spentAmount < b.amountLimit,
    );
    if (unmet.length === 0) return null;
    const names = unmet.map((b) => b.categoryName || "Ngân sách chung").join(", ");
    const totalMissing = unmet.reduce((sum, b) => sum + b.remainingAmount, 0);
    const prompt = isStartOfMonth
      ? "Đầu tháng — nhớ hoàn thành mục tiêu tối thiểu cho"
      : "Sắp hết tháng! Chưa đạt mức tối thiểu cho";
    message = `${prompt}: ${names} (còn thiếu ${money(totalMissing)}).`;
  }

  return (
    <div className="notice warning">
      <span>{message}</span>
      {showLink && budgets.length === 0 && (
        <Link to="/budgets?tab=budgets">Đặt ngân sách ngay</Link>
      )}
    </div>
  );
}
