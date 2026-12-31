import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Flame,
  Receipt,
  Repeat,
  Target,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import { money } from "../../lib/format";
import { Empty } from "../../components/ui";

export interface SpendingVisuals {
  month: string;
  pace: {
    daysInMonth: number;
    daysElapsed: number;
    daysRemaining: number;
    isPastMonth: boolean;
    isFutureMonth: boolean;
    totalSpent: number;
    overallBudget: number | null;
    overallBudgetType: "max" | "min" | null;
    avgDailySpent: number;
    projectedTotal: number;
    projectedDelta: number | null;
    safeDailyBudget: number | null;
    cumulativeSeries: Array<{
      day: number;
      date: string;
      actual: number | null;
      projected: number | null;
      ideal: number | null;
    }>;
  };
  habits: {
    byWeekday: Array<{ label: string; isoDow: number; total: number; count: number }>;
    byTimeOfDay: Array<{ key: string; label: string; total: number; count: number }>;
    weekdayAvg: number;
    weekendAvg: number;
    weekendRatio: number | null;
    smallLeaks: {
      threshold: number;
      count: number;
      total: number;
      sharePercent: number;
    };
    peakWeekday: string | null;
    peakTimeOfDay: string | null;
  };
  monthlyTrend: {
    months: Array<{ month: string; label: string; total: number; isCurrent: boolean }>;
    avgPrevious3m: number;
    changePercent: number | null;
  };
  categories: Array<{
    categoryId: string | null;
    categoryName: string;
    color: string;
    spent: number;
    budget: number | null;
    budgetType: "max" | "min" | null;
    avg3m: number;
    remaining: number | null;
    projected: number;
    txCount: number;
  }>;
  groupSummary: {
    groupCount: number;
    paidForGroups: number;
    myGroupShare: number;
    netBalance: number;
    effectiveTotal: number;
    unsettledMonthsCount: number;
    groups: Array<{
      id: string;
      name: string;
      paid: number;
      owed: number;
      balance: number;
    }>;
  };
  receiptHighlights: {
    enabled: boolean;
    topMerchants: Array<{ name: string; count: number; total: number }>;
    topItems: Array<{ name: string; count: number; total: number }>;
  };
  discipline: {
    activeGoalsCount: number;
    completedGoalsCount: number;
    avgGoalProgress: number;
    minBudgetsMissing: Array<{
      name: string;
      missing: number;
      target: number;
      spent: number;
    }>;
    currentStreak: number;
    longestStreak: number;
    totalPoints: number;
  };
}

const compactVnd = (v: number) =>
  Intl.NumberFormat("vi", { notation: "compact", maximumFractionDigits: 1 }).format(v);

export function SpendingInsightsCharts({ visuals }: { visuals: SpendingVisuals }) {
  const { pace, habits, monthlyTrend, groupSummary, receiptHighlights, discipline } =
    visuals;
  const maxWeekdayTotal = Math.max(0, ...habits.byWeekday.map((w) => w.total));
  const maxSlotTotal = Math.max(1, ...habits.byTimeOfDay.map((s) => s.total));
  const overProjected = pace.projectedDelta !== null && pace.projectedDelta > 0;
  const hasAnySpending = pace.totalSpent > 0;

  const groupChartData = [
    { name: "Cá nhân", value: pace.totalSpent, color: "#0d5c48" },
    { name: "Chịu nhóm", value: groupSummary.myGroupShare, color: "#2b7fb8" },
    { name: "Ứng hộ", value: groupSummary.paidForGroups, color: "#e08e26" },
  ];

  const hasDiscipline =
    discipline.activeGoalsCount > 0 ||
    discipline.completedGoalsCount > 0 ||
    discipline.currentStreak > 0 ||
    discipline.minBudgetsMissing.length > 0;

  return (
    <div className="ai-visuals">
      {/* KPI strip */}
      <div className="ai-kpi-grid">
        <div className="ai-kpi">
          <small>Đã chi ({pace.daysElapsed}/{pace.daysInMonth} ngày)</small>
          <strong>{money(pace.totalSpent)}</strong>
        </div>
        <div className="ai-kpi">
          <small>Tốc độ trung bình</small>
          <strong>{money(pace.avgDailySpent)}/ngày</strong>
        </div>
        <div className={"ai-kpi" + (overProjected ? " danger" : "")}>
          <small>Dự kiến cuối tháng</small>
          <strong>{money(pace.projectedTotal)}</strong>
          {pace.projectedDelta !== null && (
            <span className={overProjected ? "ai-kpi-tag neg" : "ai-kpi-tag pos"}>
              {overProjected
                ? `Vượt ${money(pace.projectedDelta)}`
                : `Dư ${money(-pace.projectedDelta)}`}
            </span>
          )}
        </div>
        <div className="ai-kpi accent">
          <small>
            {pace.isPastMonth
              ? "So với TB 3 tháng"
              : "Nên chi tối đa/ngày"}
          </small>
          {pace.isPastMonth ? (
            <strong>
              {monthlyTrend.changePercent === null
                ? "—"
                : `${monthlyTrend.changePercent > 0 ? "+" : ""}${monthlyTrend.changePercent}%`}
            </strong>
          ) : (
            <strong>
              {pace.safeDailyBudget !== null
                ? `${money(pace.safeDailyBudget)}/ngày`
                : "Chưa đặt trần"}
            </strong>
          )}
          {!pace.isPastMonth && pace.daysRemaining > 0 && (
            <span className="ai-kpi-tag">Còn {pace.daysRemaining} ngày</span>
          )}
        </div>
      </div>

      {/* Chart 1: Cumulative pace & projection */}
      <section className="ai-chart-card">
        <div className="ai-chart-head">
          <div>
            <h3>Tốc độ chi &amp; dự báo cuối tháng</h3>
            <small className="muted">
              Thực tế lũy kế so với đường dự báo và trần ngân sách
            </small>
          </div>
        </div>
        {hasAnySpending ? (
          <>
            <ResponsiveContainer width="100%" height={210} minWidth={0}>
              <ComposedChart
                data={pace.cumulativeSeries}
                margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="#e5ebe6" />
                <XAxis
                  dataKey="day"
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  width={48}
                  tickFormatter={compactVnd}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip
                  labelFormatter={(d) => `Ngày ${d}`}
                  formatter={(val, name) => [money(Number(val)), String(name)]}
                />
                {pace.overallBudget !== null && pace.overallBudgetType !== "min" && (
                  <ReferenceLine
                    y={pace.overallBudget}
                    stroke="#d4452b"
                    strokeDasharray="5 4"
                    label={{
                      value: "Hạn mức",
                      position: "insideTopRight",
                      fill: "#b43c1e",
                      fontSize: 11,
                    }}
                  />
                )}
                {pace.overallBudget !== null && (
                  <Line
                    dataKey="ideal"
                    name="Nhịp đều"
                    type="linear"
                    stroke="#9ab0a7"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                    dot={false}
                    connectNulls
                  />
                )}
                <Area
                  dataKey="actual"
                  name="Thực tế"
                  type="monotone"
                  stroke="#0d5c48"
                  fill="#cde9dc"
                  strokeWidth={2.5}
                  connectNulls={false}
                />
                {!pace.isPastMonth && (
                  <Line
                    dataKey="projected"
                    name="Dự báo"
                    type="monotone"
                    stroke={overProjected ? "#d4452b" : "#2b7fb8"}
                    strokeDasharray="5 4"
                    strokeWidth={2.2}
                    dot={false}
                    connectNulls
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
            <div className="ai-legend">
              <span><i style={{ background: "#0d5c48" }} />Thực tế</span>
              {!pace.isPastMonth && (
                <span>
                  <i style={{ background: overProjected ? "#d4452b" : "#2b7fb8" }} />
                  Dự báo cuối tháng
                </span>
              )}
              {pace.overallBudget !== null && (
                <span><i style={{ background: "#9ab0a7" }} />Nhịp đều</span>
              )}
            </div>
          </>
        ) : (
          <Empty>Chưa có khoản chi nào trong tháng này.</Empty>
        )}
      </section>

      {/* Chart 2 & 3: 2-column grid on desktop */}
      <div className="ai-chart-grid-2">
        <section className="ai-chart-card">
          <div className="ai-chart-head">
            <div>
              <h3>Xu hướng 4 tháng gần nhất</h3>
              <small className="muted">
                Trung bình 3 tháng trước: {money(monthlyTrend.avgPrevious3m)}
              </small>
            </div>
            {monthlyTrend.changePercent !== null && (
              <span
                className={
                  "ai-trend-pill " +
                  (monthlyTrend.changePercent > 5
                    ? "neg"
                    : monthlyTrend.changePercent < -5
                      ? "pos"
                      : "")
                }
              >
                {monthlyTrend.changePercent > 0 ? (
                  <TrendingUp size={13} />
                ) : (
                  <TrendingDown size={13} />
                )}
                {monthlyTrend.changePercent > 0 ? "+" : ""}
                {monthlyTrend.changePercent}%
              </span>
            )}
          </div>
          <ResponsiveContainer width="100%" height={180} minWidth={0}>
            <BarChart
              data={monthlyTrend.months}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            >
              <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="#e5ebe6" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12 }} />
              <YAxis
                width={48}
                tickFormatter={compactVnd}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11 }}
              />
              <Tooltip formatter={(val) => [money(Number(val)), "Tổng chi"]} />
              <Bar dataKey="total" radius={[8, 8, 0, 0]} maxBarSize={42}>
                {monthlyTrend.months.map((m) => (
                  <Cell
                    key={m.month}
                    fill={m.isCurrent ? "#0d5c48" : "#b8d5c9"}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="ai-chart-card">
          <div className="ai-chart-head">
            <div>
              <h3>Chi tiêu theo thứ trong tuần</h3>
              <small className="muted">
                {habits.weekendRatio !== null
                  ? `Cuối tuần bằng ${habits.weekendRatio}× ngày thường`
                  : "So sánh nhịp chi đầu tuần và cuối tuần"}
              </small>
            </div>
            {habits.smallLeaks.count > 0 && (
              <span className="ai-leak-pill" title="Các khoản nhỏ dưới 50.000đ">
                <Repeat size={12} />
                {habits.smallLeaks.count} khoản &lt;50k ({habits.smallLeaks.sharePercent}%)
              </span>
            )}
          </div>
          {hasAnySpending ? (
            <ResponsiveContainer width="100%" height={180} minWidth={0}>
              <BarChart
                data={habits.byWeekday}
                margin={{ top: 8, right: 6, left: 0, bottom: 0 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="#e5ebe6" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12 }} />
                <YAxis
                  width={48}
                  tickFormatter={compactVnd}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip
                  formatter={(val) => [money(Number(val)), "Tổng chi"]}
                />
                <Bar dataKey="total" radius={[8, 8, 0, 0]} maxBarSize={32}>
                  {habits.byWeekday.map((w) => (
                    <Cell
                      key={w.isoDow}
                      fill={
                        w.total === maxWeekdayTotal && maxWeekdayTotal > 0
                          ? "#e05a2b"
                          : w.isoDow >= 6
                            ? "#54a289"
                            : "#b8d5c9"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <Empty>Chưa đủ dữ liệu theo ngày trong tuần.</Empty>
          )}
        </section>
      </div>

      {/* Time of day bars + small leaks summary */}
      {hasAnySpending && (
        <section className="ai-chart-card">
          <div className="ai-chart-head">
            <div>
              <h3>Khung giờ chi tiêu &amp; rò rỉ nhỏ</h3>
              <small className="muted">
                {habits.peakTimeOfDay
                  ? `Cao điểm: ${habits.peakTimeOfDay}`
                  : "Phân bố theo 4 khung giờ trong ngày"}
              </small>
            </div>
            {habits.smallLeaks.total > 0 && (
              <small className="ai-leak-sum">
                Tổng khoản &lt;50k: <strong>{money(habits.smallLeaks.total)}</strong>
              </small>
            )}
          </div>
          <div className="ai-slot-list">
            {habits.byTimeOfDay.map((slot) => {
              const pct = Math.round((slot.total / maxSlotTotal) * 100);
              const isPeak = slot.total === maxSlotTotal && slot.total > 0;
              return (
                <div key={slot.key} className="ai-slot-row">
                  <span className="ai-slot-label">{slot.label}</span>
                  <div className="ai-slot-track">
                    <span
                      className={isPeak ? "ai-slot-fill peak" : "ai-slot-fill"}
                      style={{ width: `${slot.total > 0 ? Math.max(4, pct) : 0}%` }}
                    />
                  </div>
                  <strong className="ai-slot-val">
                    {money(slot.total)}
                    <small> · {slot.count} lần</small>
                  </strong>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Group vs Personal spending chart */}
      {groupSummary.groupCount > 0 && (
        <section className="ai-chart-card">
          <div className="ai-chart-head">
            <div>
              <h3>
                <Users size={15} className="inline-icon" /> Cá nhân &amp; chi tiêu nhóm
              </h3>
              <small className="muted">
                Tổng thực chịu (cá nhân + phần nhóm):{" "}
                <strong>{money(groupSummary.effectiveTotal)}</strong>
              </small>
            </div>
            <Link to="/groups" className="pocket-link">
              Mở nhóm
            </Link>
          </div>
          <ResponsiveContainer width="100%" height={160} minWidth={0}>
            <BarChart
              data={groupChartData}
              layout="vertical"
              margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
            >
              <CartesianGrid horizontal={false} strokeDasharray="4 4" stroke="#e5ebe6" />
              <XAxis
                type="number"
                tickFormatter={compactVnd}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11 }}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={78}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12 }}
              />
              <Tooltip formatter={(val) => [money(Number(val)), "Số tiền"]} />
              <Bar dataKey="value" radius={[0, 8, 8, 0]} maxBarSize={26}>
                {groupChartData.map((row) => (
                  <Cell key={row.name} fill={row.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          {groupSummary.unsettledMonthsCount > 0 && (
            <small className="ai-group-note">
              Đang có <strong>{groupSummary.unsettledMonthsCount}</strong> kỳ chi
              tiêu nhóm chưa quyết toán.
              {groupSummary.netBalance !== 0 && (
                <>
                  {" "}
                  Tháng này bạn{" "}
                  <strong>
                    {groupSummary.netBalance > 0
                      ? `được nhận +${money(groupSummary.netBalance)}`
                      : `cần trả −${money(-groupSummary.netBalance)}`}
                  </strong>
                  .
                </>
              )}
            </small>
          )}
        </section>
      )}

      {/* Optional Receipt Highlights */}
      {receiptHighlights.enabled &&
        (receiptHighlights.topMerchants.length > 0 ||
          receiptHighlights.topItems.length > 0) && (
          <section className="ai-chart-card">
            <div className="ai-chart-head">
              <div>
                <h3>
                  <Receipt size={15} className="inline-icon" /> Cửa hàng &amp; món lặp lại
                </h3>
                <small className="muted">Tổng hợp từ hóa đơn bạn đã quét</small>
              </div>
            </div>
            <div className="ai-rank-grid">
              {receiptHighlights.topMerchants.length > 0 && (
                <div className="ai-rank-col">
                  <span className="field-label">Cửa hàng thường mua</span>
                  {receiptHighlights.topMerchants.map((m) => (
                    <div key={m.name} className="ai-rank-row">
                      <span className="ai-rank-name">{m.name}</span>
                      <small>{m.count} lần</small>
                      <strong>{money(m.total)}</strong>
                    </div>
                  ))}
                </div>
              )}
              {receiptHighlights.topItems.length > 0 && (
                <div className="ai-rank-col">
                  <span className="field-label">Món mua lặp lại</span>
                  {receiptHighlights.topItems.map((it) => (
                    <div key={it.name} className="ai-rank-row">
                      <span className="ai-rank-name">{it.name}</span>
                      <small>{it.count} lần</small>
                      <strong>{money(it.total)}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

      {/* Goals & Discipline Strip */}
      {hasDiscipline && (
        <section className="ai-chart-card ai-discipline-card">
          <div className="ai-discipline-row">
            {(discipline.activeGoalsCount > 0 ||
              discipline.completedGoalsCount > 0) && (
              <Link to="/goals" className="ai-disc-item">
                <Target size={18} />
                <span>
                  <strong>
                    {discipline.activeGoalsCount} mục tiêu đang mở
                  </strong>
                  <small>
                    Tiến độ TB {discipline.avgGoalProgress}% · Đã xong{" "}
                    {discipline.completedGoalsCount}
                  </small>
                </span>
              </Link>
            )}
            {discipline.currentStreak > 0 && (
              <Link to="/reflections" className="ai-disc-item streak">
                <Flame size={18} />
                <span>
                  <strong>Chuỗi {discipline.currentStreak} ngày</strong>
                  <small>
                    Kỷ lục {discipline.longestStreak} ngày ·{" "}
                    {discipline.totalPoints}đ
                  </small>
                </span>
              </Link>
            )}
          </div>
          {discipline.minBudgetsMissing.length > 0 && (
            <div className="ai-min-missing">
              <small className="field-label">Chưa đạt mức tối thiểu</small>
              {discipline.minBudgetsMissing.map((mb) => (
                <div key={mb.name} className="ai-rank-row">
                  <span className="ai-rank-name">{mb.name}</span>
                  <small>
                    {money(mb.spent)}/{money(mb.target)}
                  </small>
                  <strong className="neg-text">Thiếu {money(mb.missing)}</strong>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
