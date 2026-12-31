import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import FinanceCharts, { DailyChart } from "../../components/FinanceCharts";
import { MonthPicker } from "../../components/MobileFinance";
import { Card, Empty, ErrorText } from "../../components/ui";
import { useDeviceType } from "../../hooks/useDeviceType";
import { useData, usePeriod } from "../../lib/data";
import { money } from "../../lib/format";
import type { Overview } from "../../lib/types";

export default function ReportsPage() {
  const { mobile } = useDeviceType();
  const month = usePeriod((s) => s.month);
  const { data, error } = useData<Overview>("/stats/overview?month=" + month);
  if (error) return <ErrorText error={error} />;
  if (!data) return <Empty>Đang tải báo cáo…</Empty>;
  const change = data.spentChangePercent;
  const changeLabel =
    change == null ? "—" : (change > 0 ? "+" : "") + change + "%";
  if (mobile) {
    return (
      <>
        <div className="pocket-heading">
          <MonthPicker />
        </div>
        <Card>
          <div className="pocket-sums">
            <span>
              <small>Tổng chi tháng</small>
              <strong>{money(data.totalSpent)}</strong>
            </span>
            <span>
              <small>So với tháng trước</small>
              <strong>{changeLabel}</strong>
            </span>
          </div>
        </Card>
        <Card>
          <FinanceCharts stats={data} />
        </Card>
      </>
    );
  }
  return (
    <>
      <dl className="desk-totals card">
        <div>
          <dt>Tổng chi tháng</dt>
          <dd>{money(data.totalSpent)}</dd>
        </div>
        <div>
          <dt>Tháng trước</dt>
          <dd>{money(data.previousMonthSpent)}</dd>
        </div>
        <div>
          <dt>So với tháng trước</dt>
          <dd>{changeLabel}</dd>
        </div>
      </dl>
      <div className="desk-reports">
        <Card>
          <DailyChart stats={data} />
        </Card>
        <Card>
          <h2>Chi theo danh mục</h2>
          {[...data.byCategory]
            .sort((a, b) => b.total - a.total)
            .map((c) => {
              const percent = data.totalSpent
                ? (100 * c.total) / data.totalSpent
                : 0;
              const content = (
                <>
                  <span>{c.categoryName}</span>
                  <strong>{money(c.total)}</strong>
                  <progress
                    aria-label={c.categoryName}
                    value={percent}
                    max={100}
                  />
                  <small>{+percent.toFixed(1)}%</small>
                </>
              );
              return c.categoryId ? (
                <Link
                  key={c.categoryId}
                  className="desk-share"
                  to={"/expenses?category=" + encodeURIComponent(c.categoryId)}
                >
                  {content}
                  <ChevronRight size={16} />
                </Link>
              ) : (
                <div key={c.categoryName} className="desk-share">
                  {content}
                </div>
              );
            })}
          {!data.byCategory.length && <Empty>Chưa có dữ liệu phân bổ.</Empty>}
        </Card>
      </div>
    </>
  );
}
