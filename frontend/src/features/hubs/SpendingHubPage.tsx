import { Link } from "react-router-dom";
import {
  ChartNoAxesCombined,
  ChevronRight,
  Landmark,
  ReceiptText,
  Sparkles,
  Tags,
  Users,
  Wallet,
} from "lucide-react";
import { ErrorText } from "../../components/ui";
import { useDeviceType } from "../../hooks/useDeviceType";
import { useData, usePeriod } from "../../lib/data";
import { money } from "../../lib/format";
import type { Category, Overview } from "../../lib/types";

export default function SpendingHubPage() {
  const { mobile } = useDeviceType();
  const month = usePeriod((s) => s.month);
  const stats = useData<Overview>("/stats/overview?month=" + month);
  const cats = useData<Category[]>("/categories");

  const data = stats.data;
  const overall = data?.overallBudget;
  const allBudgets = data
    ? overall
      ? [overall, ...data.categoryBudgets]
      : data.categoryBudgets
    : [];
  const alert = allBudgets
    .filter((b) => b.budgetType !== "min" && b.alertLevel !== "safe")
    .sort((a, b) => b.percentUsed - a.percentUsed)[0];

  const budgetValue = overall
    ? overall.budgetType === "min"
      ? overall.remainingAmount > 0
        ? money(overall.remainingAmount)
        : "Đã đạt"
      : overall.remainingAmount < 0
        ? "Vượt " + money(-overall.remainingAmount)
        : money(overall.remainingAmount)
    : data?.categoryBudgets.length
      ? data.categoryBudgets.length + " danh mục"
      : "Chưa đặt";

  const budgetLabel = overall
    ? overall.budgetType === "min"
      ? overall.remainingAmount > 0
        ? "Thiếu tối thiểu"
        : "Mục tiêu tháng"
      : overall.remainingAmount < 0
        ? "Vượt hạn mức"
        : "Còn lại tháng"
    : "Đặt hạn mức chi";

  const budgetWarn = Boolean(
    overall && overall.budgetType !== "min" && overall.remainingAmount < 0,
  );

  const adviceSubtitle = alert
    ? (alert.categoryName || "Ngân sách tháng") +
      (alert.remainingAmount < 0
        ? " vượt " + money(-alert.remainingAmount)
        : " dùng " + Math.floor(alert.percentUsed) + "%")
    : "Xem gợi ý từ AI";

  const chartSubtitle =
    data?.spentChangePercent != null
      ? (data.spentChangePercent > 0 ? "+" : "") +
        data.spentChangePercent +
        "% so với tháng trước"
      : "Theo ngày và danh mục";

  return (
    <div className={mobile ? "hub-page" : "desk-hub"}>
      <h1>Chi tiêu</h1>
      <ErrorText error={stats.error || cats.error} />
      <section className="pocket-group">
        <h2 className="hub-label">Quản lý chi tiêu</h2>
        <div className="hub-grid">
          <Link className="hub-tile" to="/expenses">
            <div className="hub-tile-top">
              <span className="pocket-symbol">
                <ReceiptText size={20} />
              </span>
              <ChevronRight size={16} />
            </div>
            <strong>Sổ chi</strong>
            <b className="hub-tile-value">
              {data ? money(data.totalSpent) : "—"}
            </b>
            <small>Đã chi tháng {Number(month.slice(5))}</small>
          </Link>
          <Link
            className={"hub-tile" + (budgetWarn ? " warn" : "")}
            to="/budgets"
          >
            <div className="hub-tile-top">
              <span className="pocket-symbol" data-tone="utensils">
                <Wallet size={20} />
              </span>
              <ChevronRight size={16} />
            </div>
            <strong>Ngân sách</strong>
            <b className="hub-tile-value">{budgetValue}</b>
            <small>{budgetLabel}</small>
          </Link>
        </div>
      </section>
      <section className="pocket-group">
        <h2 className="hub-label">Công cụ &amp; phân loại</h2>
        <div className="pocket-list hub-list">
          <Link className="pocket-row" to="/groups">
            <span className="pocket-symbol" data-tone="car">
              <Users size={19} />
            </span>
            <span className="pocket-copy">
              <strong>Nhóm chi tiêu</strong>
              <small>Chia tiền chung &amp; quyết toán tháng</small>
            </span>
            <ChevronRight size={17} />
          </Link>
          <Link className="pocket-row" to="/budgets?tab=categories">
            <span className="pocket-symbol" data-tone="utensils">
              <Tags size={19} />
            </span>
            <span className="pocket-copy">
              <strong>Danh mục chi tiêu</strong>
              <small>
                {cats.data
                  ? cats.data.length + " danh mục · Biểu tượng & màu"
                  : "Thêm, sửa danh mục"}
              </small>
            </span>
            <ChevronRight size={17} />
          </Link>
          <Link className="pocket-row" to="/reports">
            <span className="pocket-symbol">
              <ChartNoAxesCombined size={19} />
            </span>
            <span className="pocket-copy">
              <strong>Biểu đồ chi tiêu</strong>
              <small>{chartSubtitle}</small>
            </span>
            <ChevronRight size={17} />
          </Link>
          <Link className="pocket-row" to="/budgets?tab=advice">
            <span className="pocket-symbol" data-tone="book">
              <Sparkles size={19} />
            </span>
            <span className="pocket-copy">
              <strong>Gợi ý chi tiêu</strong>
              <small className={alert ? "pocket-status" : undefined}>
                {adviceSubtitle}
              </small>
            </span>
            <ChevronRight size={17} />
          </Link>
          <Link className="pocket-row" to="/banks">
            <span className="pocket-symbol" data-tone="car">
              <Landmark size={19} />
            </span>
            <span className="pocket-copy">
              <strong>Ngân hàng</strong>
              <small>Liên kết tài khoản &amp; VietQR</small>
            </span>
            <ChevronRight size={17} />
          </Link>
        </div>
      </section>
    </div>
  );
}
