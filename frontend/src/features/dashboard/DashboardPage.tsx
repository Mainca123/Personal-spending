import { Link } from "react-router-dom";
import MobileDashboard, { BudgetHero } from "./MobileDashboard";
import { useDeviceType } from "../../hooks/useDeviceType";
import { Target, BookOpen, ChevronRight } from "lucide-react";
import { Card, Empty, ErrorText } from "../../components/ui";
import { AdviceLink, MobileTransactions } from "../../components/MobileFinance";
import { CategoryMark } from "../../components/CategoryMark";
import {
  useData,
  usePeriod,
  useGoalSummary,
  useTodayReflection,
} from "../../lib/data";
import { dateKey, money } from "../../lib/format";
import type { Category, Overview, Transaction } from "../../lib/types";
import { BudgetReminder } from "../budgets/BudgetReminder";

export default function DashboardPage() {
  return useDeviceType().mobile ? <MobileDashboard /> : <DesktopDashboard />;
}
function DesktopDashboard() {
  const month = usePeriod((s) => s.month);
  const stats = useData<Overview>("/stats/overview?month=" + month);
  const goals = useGoalSummary(month),
    reflection = useTodayReflection();
  const recent = useData<Transaction[]>(
    "/transactions?month=" +
      month +
      "&direction=out&limit=5&includeTotal=false",
  );
  const cats = useData<Category[]>("/categories");
  const daily = goals.data?.daily;
  const streak = reflection.data?.stats;
  const data = stats.data;
  const budgets = data?.categoryBudgets ?? [];
  const all = data?.overallBudget ? [data.overallBudget, ...budgets] : budgets;
  const ranked = [...budgets]
    .sort((a, b) => b.percentUsed - a.percentUsed)
    .slice(0, 3);
  return (
    <>
      <ErrorText
        error={
          stats.error ||
          goals.error ||
          reflection.error ||
          recent.error ||
          cats.error
        }
      />
      <div className="desk-overview">
        <BudgetHero month={month} data={data} />
        <Card className="desk-today">
          <div className="heading">
            <h2>Hôm nay</h2>
            <small>{dateKey().split("-").reverse().join("/")}</small>
          </div>
          <Link to="/goals">
            <span className="pocket-symbol">
              <Target size={20} />
            </span>
            <b>Mục tiêu</b>
            <span>
              {daily
                ? daily.total
                  ? (daily.rated ?? daily.completed) +
                    " / " +
                    daily.total +
                    " đã chấm"
                  : "Thêm mục tiêu"
                : "—"}
            </span>
            <ChevronRight size={16} />
          </Link>
          <Link to="/reflections">
            <span className="pocket-symbol" data-tone="book">
              <BookOpen size={19} />
            </span>
            <b>Nhật ký</b>
            <span>
              {streak ? "Chuỗi " + streak.currentStreak + " ngày" : "—"}
            </span>
            <ChevronRight size={16} />
          </Link>
        </Card>
        <Card className="desk-recent">
          <div className="heading">
            <h2>Khoản chi gần đây</h2>
            <Link to="/expenses">
              Xem sổ chi <ChevronRight size={16} />
            </Link>
          </div>
          <MobileTransactions
            rows={recent.data ?? []}
            categories={cats.data ?? []}
            compact
          />
          {recent.isLoading && <Empty>Đang tải khoản chi…</Empty>}
          {recent.data?.length === 0 && (
            <Empty>
              Tháng này chưa có khoản chi. Chọn “Ghi khoản chi” để bắt đầu.
            </Empty>
          )}
        </Card>
        <Card className="desk-limits">
          <div className="heading">
            <h2>Ngân sách theo danh mục</h2>
            <Link to="/budgets">
              Quản lý <ChevronRight size={16} />
            </Link>
          </div>
          {ranked.map((b) => (
            <Link
              key={b.id}
              className="desk-meter"
              to={
                b.categoryId
                  ? "/expenses?category=" + encodeURIComponent(b.categoryId)
                  : "/budgets"
              }
            >
              <CategoryMark
                category={cats.data?.find((c) => c.id === b.categoryId)}
              />
              <span className="pocket-copy">
                <strong>{b.categoryName}</strong>
                <progress
                  max={100}
                  value={Math.min(100, b.percentUsed)}
                  className={b.alertLevel}
                  aria-label={b.categoryName}
                />
                <small>
                  {b.budgetType === "min" ? "Tối thiểu · " : ""}
                  {money(b.spentAmount)} / {money(b.amountLimit)}
                </small>
              </span>
              <b className={b.alertLevel}>{Math.floor(b.percentUsed)}%</b>
            </Link>
          ))}
          {!ranked.length && (
            <Empty>
              {stats.isLoading ? (
                "Đang tải…"
              ) : (
                <Link to="/budgets">Đặt ngân sách theo danh mục</Link>
              )}
            </Empty>
          )}
          {data && <AdviceLink budgets={all} />}
        </Card>
      </div>
      {data && <BudgetReminder month={month} budgets={all} showLink />}
    </>
  );
}
