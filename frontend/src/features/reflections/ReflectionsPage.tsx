import { useState } from "react";
import { Link } from "react-router-dom";
import { useDeviceType } from "../../hooks/useDeviceType";
import { useQuery } from "@tanstack/react-query";
import { Award, Flame, Star } from "lucide-react";
import { apiClient } from "../../lib/api";
import { dateKey, PeriodPicker } from "../goals/period";
import { JournalSection } from "./JournalSection";
import { historyKey, useJournal, type HistoryDay } from "./data";

function Calendar({
  selected,
  onSelect,
}: {
  selected: string;
  onSelect: (date: string) => void;
}) {
  const month = selected.slice(0, 7);
  const history = useQuery({
    queryKey: historyKey(month),
    queryFn: () =>
      apiClient.get<HistoryDay[]>("/reflections/history?month=" + month),
  });
  const [year, number] = month.split("-").map(Number);
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7;
  const days = new Map(history.data?.map((d) => [d.date, d]));
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="text-xl font-semibold">
        Lịch giữ chuỗi · {month.slice(5)}/{year}
      </h2>
      {history.isError ? (
        <button onClick={() => history.refetch()}>
          Chưa tải được lịch · Thử lại
        </button>
      ) : history.isPending ? (
        <p>Đang tải lịch…</p>
      ) : (
        <>
          <div className="grid max-w-xl grid-cols-7 gap-y-1 text-center text-sm">
            {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((d) => (
              <span key={d} className="py-1 text-slate-600">
                {d}
              </span>
            ))}
            {Array.from({ length: offset }, (_, i) => (
              <span key={"pad" + i} />
            ))}
            {Array.from({ length: count }, (_, i) => {
              const key = month + "-" + String(i + 1).padStart(2, "0");
              const day = days.get(key);
              const status = day?.isComplete
                ? "Hoàn thiện"
                : day?.isQualified
                  ? "Giữ chuỗi"
                  : "Chưa đạt chuẩn";
              return (
                <button
                  key={key}
                  aria-label={key + " · " + status}
                  aria-pressed={key === selected}
                  disabled={key > dateKey()}
                  onClick={() => onSelect(key)}
                  className={
                    "mx-px min-h-11 rounded-lg disabled:opacity-40 " +
                    (day?.isComplete
                      ? "bg-emerald-700 text-white"
                      : day?.isQualified
                        ? "bg-emerald-100 text-emerald-900"
                        : "bg-slate-50") +
                    (key === selected
                      ? " ring-2 ring-inset ring-indigo-500"
                      : "")
                  }
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <p className="flex flex-wrap gap-3 text-sm text-slate-600">
            <span>⬜ Chưa đạt chuẩn</span>
            <span className="rounded bg-emerald-100 px-2">Giữ chuỗi</span>
            <span className="rounded bg-emerald-700 px-2 text-white">
              Hoàn thiện
            </span>
          </p>
        </>
      )}
    </section>
  );
}

export default function ReflectionsPage() {
  const { mobile } = useDeviceType();
  const [date, setDate] = useState(() => dateKey());
  const journal = useJournal(date);
  const day = journal.data;
  return (
    <div className="space-y-5 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">
          Nhật ký việc tốt
        </h1>
        <PeriodPicker value={date} onChange={setDate} max={dateKey()} />
      </header>
      {journal.isError && (
        <button onClick={() => journal.refetch()}>
          Chưa tải được nhật ký · Thử lại
        </button>
      )}
      {journal.isPending && <p>Đang tải nhật ký…</p>}
      {day && (
        <>
          {mobile ? (
            <section className="pocket-journal">
              <div className="pocket-heading">
                <h2>
                  {day.isDayComplete
                    ? "Đã hoàn tất nhật ký"
                    : "Nhật ký trong ngày"}
                </h2>
                <Link to="/settings?tab=mail">Giờ nhắc</Link>
              </div>
              <progress
                value={Number(day.good.length > 0) + Number(day.bad.length > 0)}
                max={2}
                aria-label="Tiến độ nhật ký"
              />
              <p>
                {day.stats.totalPoints} điểm · Chuỗi {day.stats.currentStreak}{" "}
                ngày · Kỷ lục {day.stats.longestStreak} ngày
              </p>
            </section>
          ) : (
            <section className="rounded-2xl bg-teal-950 p-5 text-white">
              <dl className="grid gap-4 sm:grid-cols-3">
                {[
                  {
                    label: "Tổng điểm tích lũy",
                    value: day.stats.totalPoints,
                    icon: Star,
                  },
                  {
                    label: "Chuỗi hiện tại",
                    value: day.stats.currentStreak + " ngày",
                    icon: Flame,
                  },
                  {
                    label: "Kỷ lục chuỗi",
                    value: day.stats.longestStreak + " ngày",
                    icon: Award,
                  },
                ].map(({ label, value, icon: Icon }) => (
                  <div key={label}>
                    <dt className="flex items-center gap-2 text-sm text-teal-100">
                      <Icon size={16} />
                      {label}
                    </dt>
                    <dd className="text-2xl font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 border-t border-teal-700 pt-3">
                {date === dateKey() ? "Hôm nay" : date} ·{" "}
                {day.isDayComplete
                  ? "Hoàn thiện nhật ký ngày ★"
                  : day.isGoodQualified
                    ? "Đã giữ chuỗi ✓"
                    : "Chưa đạt chuẩn"}
              </p>
            </section>
          )}
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {(["good", "bad"] as const).map((type) => (
              <JournalSection key={date + type} day={day} type={type} />
            ))}
          </div>
        </>
      )}
      <Calendar selected={date} onSelect={setDate} />
    </div>
  );
}
