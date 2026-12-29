import { AlertTriangle, ChevronRight, Target } from "lucide-react";
import { Link } from "react-router-dom";
import { AdviceLink, MobileTransactions } from "../../components/MobileFinance";
import { ErrorText, Empty } from "../../components/ui";
import { useData, useGoalSummary, usePeriod } from "../../lib/data";
import { dateKey, money } from "../../lib/format";
import type { Category, Overview, Transaction } from "../../lib/types";

function Landscape({ exceeded = false }: { exceeded?: boolean }) {
  return (
    <svg
      className="pocket-land"
      viewBox="0 0 176 114"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <circle
        cx="124"
        cy="41"
        r="21"
        fill={exceeded ? "#ff6b6b" : "#d1fb98"}
      />
      <path
        d="M0 85 Q33 44 66 58 T142 47 Q165 37 180 44V114H0Z"
        fill={exceeded ? "#7f1d1d" : "#53977d"}
      />
      <path
        d="M0 81Q49 41 114 72T190 52V114H0Z"
        fill={exceeded ? "#651418" : "#307c68"}
      />
      <path
        d="M0 91C56 71 102 112 176 56V114H0Z"
        fill={exceeded ? "#4c0f13" : "#22604e"}
      />
      <path
        d="M0 96Q56 74 112 95T176 86V114H0Z"
        fill={exceeded ? "#35090d" : "#10483e"}
      />
      <path
        d="M71 30q4-2 8 3 3-6 8-6m-27-9q4-2 7 2 1-4 6-4"
        stroke="white"
        opacity=".85"
        fill="none"
        strokeLinecap="round"
        strokeWidth="1.5"
      />
      <path
        d="m141 80 8-19 8 19h-5v8h-6v-8zm12-8 9-25 9 25h-6v10h-6V72z"
        fill={exceeded ? "#2b070a" : "#10483e"}
      />
    </svg>
  );
}
export function BudgetHero({
  month,
  data,
}: {
  month: string;
  data?: Overview;
}) {
  const overall = data?.overallBudget;
  const minimum = overall?.budgetType === "min";
  const exceeded = Boolean(overall && !minimum && overall.remainingAmount < 0);
  const title = !overall
    ? "Tổng chi tháng"
    : minimum
      ? overall.remainingAmount > 0
        ? "Còn thiếu để đạt tối thiểu"
        : "Đã đạt mức tối thiểu"
      : exceeded
        ? "Đã vượt ngân sách"
        : "Còn có thể chi";
  const amount = overall
    ? minimum && overall.remainingAmount <= 0
      ? overall.spentAmount
      : Math.abs(overall.remainingAmount)
    : data?.totalSpent;

  return (
    <Link
      className={"pocket-hero" + (exceeded ? " exceeded" : "")}
      to="/budgets"
    >
      <Landscape exceeded={exceeded} />
      <span className="pocket-caption">
        Ngân sách tháng {Number(month.slice(5))}/{month.slice(0, 4)}{" "}
        <ChevronRight size={15} />
      </span>
      <span className={exceeded ? "pocket-alert-label" : undefined}>
        {exceeded && <AlertTriangle size={15} aria-hidden="true" />}
        {title}
      </span>
      <strong
        className={
          "pocket-amount" +
          (amount && amount >= 100000000 ? " large" : "") +
          (exceeded ? " exceeded" : "")
        }
      >
        {amount == null ? "—" : money(amount)}
      </strong>
      {overall ? (
        <>
          <progress
            aria-label="Tỷ lệ đã chi"
            max={100}
            value={Math.min(100, overall.percentUsed)}
          />
          <span className="pocket-sums">
            <span>
              Đã chi <b>{money(overall.spentAmount)}</b>
            </span>
            <span>
              {minimum ? "Tối thiểu" : "Tổng"} {money(overall.amountLimit)}
            </span>
          </span>
        </>
      ) : (
        <b className="pocket-setup">
          {data ? "Đặt ngân sách tháng" : "Đang tải ngân sách…"}{" "}
          <ChevronRight size={16} />
        </b>
      )}
    </Link>
  );
}
export default function MobileDashboard() {
  const month = usePeriod((s) => s.month);
  const stats = useData<Overview>("/stats/overview?month=" + month);
  const recent = useData<Transaction[]>(
    "/transactions?month=" +
      month +
      "&direction=out&limit=2&includeTotal=false",
  );
  const cats = useData<Category[]>("/categories");
  const goals = useGoalSummary(month);
  const day = goals.data?.daily;
  const data = stats.data,
    overall = data?.overallBudget;
  const rows = recent.data ?? [];
  const today =
    rows.length > 0 &&
    rows.every((t) => dateKey(new Date(t.transactionDate)) === dateKey());
  return (
    <>
      <ErrorText
        error={stats.error || recent.error || goals.error || cats.error}
      />
      <BudgetHero month={month} data={data} />
      {data && (
        <AdviceLink
          budgets={
            overall ? [overall, ...data.categoryBudgets] : data.categoryBudgets
          }
        />
      )}
      <section>
        <div className="pocket-heading">
          <h2>{today ? "Hôm nay" : "Chi gần đây"}</h2>
          <Link to="/expenses">
            Xem sổ chi <ChevronRight size={16} />
          </Link>
        </div>
        <MobileTransactions rows={rows} compact categories={cats.data ?? []} />
        {recent.isLoading && <p>Đang tải khoản chi…</p>}
        {recent.data && !rows.length && (
          <div className="pocket-list">
            <Empty>
              Tháng này chưa có khoản chi. Chọn “Ghi khoản chi” để bắt đầu.
            </Empty>
          </div>
        )}
      </section>
      <Link className="pocket-row pocket-goal" to="/goals">
        <span className="pocket-symbol" data-tone="car">
          <Target size={21} />
        </span>
        <span className="pocket-copy">
          <strong>Mục tiêu hôm nay</strong>
          <small>
            {day
              ? day.total
                ? (day.rated ?? day.completed) +
                  " / " +
                  day.total +
                  " đã chấm" +
                  (day.percent != null ? " · TB " + day.percent + "%" : "")
                : "Thêm việc cần làm"
              : "Đang tải…"}
          </small>
        </span>
        <ChevronRight size={18} />
      </Link>
    </>
  );
}
