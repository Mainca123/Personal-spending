import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import {
  Wallet,
  Target,
  Flame,
  ChartPie,
  TriangleAlert,
  Landmark,
  Tags,
  PiggyBank,
} from "lucide-react";
import { Card, Empty, ErrorText, ProgressBar } from "../../components/ui";
import {
  useData,
  usePeriod,
  useSavings,
  useGoalSummary,
  useTodayReflection,
} from "../../lib/data";
import { dateTime, money } from "../../lib/format";
import type { Overview, Transaction } from "../../lib/types";
import { BudgetMeter } from "../budgets/BudgetMeter";
const Charts = lazy(() => import("../../components/FinanceCharts"));
const TodayGoalsWidget = lazy(() =>
  import("./widgets/TodayGoalsWidget").then((m) => ({
    default: m.TodayGoalsWidget,
  })),
);
const TodayReflectionWidget = lazy(() =>
  import("./widgets/TodayReflectionWidget").then((m) => ({
    default: m.TodayReflectionWidget,
  })),
);
export default function DashboardPage() {
  const month = usePeriod((s) => s.month),
    stats = useData<Overview>("/stats/overview?month=" + month);
  const goals = useGoalSummary(month),
    reflection = useTodayReflection();
  const savings = useSavings(month);
  const recent = useData<Transaction[]>(
    "/transactions?month=" + month + "&direction=out&limit=5",
  );
  const s = stats.data,
    budgets = s
      ? [...(s.overallBudget ? [s.overallBudget] : []), ...s.categoryBudgets]
      : [];
  const exceeded = budgets.filter((b) => b.alertLevel === "exceeded").length,
    warnings = budgets.filter((b) => b.alertLevel === "warning").length;
  const kpis = [
    {
      icon: Wallet,
      title: "Tổng chi tháng",
      value: s ? money(s.totalSpent) : "—",
      detail:
        s?.spentChangePercent != null
          ? (s.spentChangePercent > 0 ? "+" : "") +
            s.spentChangePercent +
            "% so với tháng trước"
          : "So với tháng trước: —",
    },
    {
      icon: ChartPie,
      title: "Ngân sách còn lại",
      value: s?.overallBudget ? money(s.overallBudget.remainingAmount) : "—",
      detail: s?.overallBudget
        ? "Hạn mức " + money(s.overallBudget.amountLimit)
        : "Chưa đặt ngân sách chung",
    },
    {
      icon: Target,
      title: "Mục tiêu hôm nay",
      value: goals.data
        ? goals.data.daily.completed + " / " + goals.data.daily.total
        : "—",
      detail: "Mục tiêu đã hoàn thành",
    },
    {
      icon: Flame,
      title: "Chuỗi việc tốt",
      value: reflection.data
        ? reflection.data.stats.currentStreak + " ngày"
        : "—",
      detail: reflection.data
        ? reflection.data.stats.totalPoints + " điểm tích lũy"
        : "Điểm tích lũy: —",
    },
  ];
  return (
    <>
      <h1>Tổng quan</h1>
      <div className="quick-links">
        <Link to="/budgets?tab=budgets" className="quick-link">
          <PiggyBank size={20} />
          <span>Ngân sách</span>
        </Link>
        <Link to="/budgets?tab=categories" className="quick-link">
          <Tags size={20} />
          <span>Danh mục</span>
        </Link>
        <Link to="/banks" className="quick-link">
          <Landmark size={20} />
          <span>Nối ngân hàng</span>
        </Link>
      </div>
      <ErrorText error={stats.error || goals.error || reflection.error} />
      <div className="kpis">
        {kpis.map((k) => (
          <Card key={k.title}>
            <k.icon size={21} />
            <p>{k.title}</p>
            <strong>{k.value}</strong>
            <small>{k.detail}</small>
          </Card>
        ))}
      </div>
      {exceeded + warnings > 0 && (
        <div className={"notice " + (exceeded ? "exceeded" : "warning")}>
          <TriangleAlert size={19} />
          {[
            exceeded && exceeded + " ngân sách đã vượt hạn mức",
            warnings && warnings + " ngân sách sắp vượt",
          ]
            .filter(Boolean)
            .join(" · ")}{" "}
          <Link to="/budgets">Xem ngân sách</Link>
        </div>
      )}
      <div className="dashboard-grid">
        <Card>
          {s ? (
            <Suspense fallback="Đang tải biểu đồ…">
              <Charts stats={s} />
            </Suspense>
          ) : (
            <Empty>
              {stats.isLoading ? "Đang tải thống kê…" : "Chưa có thống kê."}
            </Empty>
          )}
        </Card>
        <Card>
          <div className="heading">
            <h2>Theo dõi ngân sách</h2>
            <Link to="/budgets">Quản lý</Link>
          </div>
          {budgets.length ? (
            budgets.map((b) => <BudgetMeter key={b.id} budget={b} />)
          ) : (
            <Empty>Chưa đặt ngân sách tháng này.</Empty>
          )}
          <div className="meter border-t border-[var(--edge)]">
            <div className="heading">
              <strong>Tiết kiệm tối thiểu</strong>
              <Link to="/budgets">
                {savings.data && !savings.data.target ? "Đặt mục tiêu" : "Xem tiết kiệm"}
              </Link>
            </div>
            <ErrorText error={savings.error} />
            {savings.isLoading && <small>Đang tải tiết kiệm…</small>}
            {savings.data && (
              <>
                <span>
                  {money(savings.data.savedAmount)} /{" "}
                  {savings.data.target ? money(savings.data.target.minAmount) : "Chưa đặt mục tiêu"}
                </span>
                {savings.data.target && (
                  <ProgressBar
                    value={savings.data.percentAchieved}
                    className={savings.data.isAchieved ? "safe" : "warning"}
                  />
                )}
              </>
            )}
          </div>
        </Card>
      </div>
      <div className="columns">
        <Suspense fallback="Đang tải mục tiêu…">
          <TodayGoalsWidget />
        </Suspense>
        <Suspense fallback="Đang tải nhật ký…">
          <TodayReflectionWidget />
        </Suspense>
      </div>
      <Card>
        <div className="heading">
          <h2>Giao dịch gần đây</h2>
          <Link to="/expenses">Xem tất cả</Link>
        </div>
        <ErrorText error={recent.error} />
        {recent.data?.map((t) => {
          const cls =
            t.status === "cancelled"
              ? "tx-cancelled"
              : t.direction === "in"
                ? "tx-in"
                : "tx-out";
          return (
            <article className={"tx " + cls} key={t.id}>
              <div>
                <strong>{t.description || "Giao dịch"}</strong>
                <small>{dateTime(t.transactionDate)}</small>
              </div>
              <b className={"tx-amount " + cls}>
                {t.direction === "in" ? "+" : "−"}
                {money(t.amount)}
              </b>
            </article>
          );
        })}
        {recent.data?.length === 0 && <Empty>Chưa có giao dịch.</Empty>}
      </Card>
    </>
  );
}
