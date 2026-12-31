import { Link } from "react-router-dom";
import { BookOpen, ChevronRight, Target } from "lucide-react";
import { ErrorText } from "../../components/ui";
import { useDeviceType } from "../../hooks/useDeviceType";
import { useGoalSummary, usePeriod } from "../../lib/data";
import { dateKey } from "../../lib/format";
import { useJournal } from "../reflections/data";

export default function PlanHubPage() {
  const { mobile } = useDeviceType();
  const month = usePeriod((s) => s.month);
  const goals = useGoalSummary(month);
  const journal = useJournal(dateKey());

  const daily = goals.data?.daily;
  const goalsValue = daily
    ? daily.total
      ? (daily.rated ?? daily.completed) + "/" + daily.total
      : "0 việc"
    : "—";
  const goalsLabel = daily
    ? daily.total
      ? daily.percent != null
        ? "Đã chấm · TB " + daily.percent + "%"
        : "Đã chấm hôm nay"
      : "Chưa có mục tiêu"
    : "Ngày, tháng, dài hạn";

  const day = journal.data;
  const journalValue = day ? day.stats.currentStreak + " ngày" : "—";
  const journalLabel = day
    ? day.isDayComplete
      ? "Hôm nay đã xong"
      : day.isGoodQualified
        ? "Đã giữ chuỗi"
        : "Chưa ghi hôm nay"
    : "Chuỗi ghi chép";

  return (
    <div className={mobile ? "hub-page" : "desk-hub"}>
      <h1>Kế hoạch</h1>
      <ErrorText error={goals.error || journal.error} />
      <section className="pocket-group">
        <h2 className="hub-label">Mục tiêu &amp; nhật ký</h2>
        <div className="hub-grid">
          <Link className="hub-tile" to="/goals">
            <div className="hub-tile-top">
              <span className="pocket-symbol" data-tone="car">
                <Target size={20} />
              </span>
              <ChevronRight size={16} />
            </div>
            <strong>Mục tiêu</strong>
            <b className="hub-tile-value">{goalsValue}</b>
            <small>{goalsLabel}</small>
          </Link>
          <Link className="hub-tile" to="/reflections">
            <div className="hub-tile-top">
              <span className="pocket-symbol" data-tone="book">
                <BookOpen size={20} />
              </span>
              <ChevronRight size={16} />
            </div>
            <strong>Nhật ký</strong>
            <b className="hub-tile-value">{journalValue}</b>
            <small>{journalLabel}</small>
          </Link>
        </div>
      </section>
    </div>
  );
}
