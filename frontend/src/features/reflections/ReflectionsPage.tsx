import { useState } from "react";
import { MobileJournal } from "./MobileJournal";
import { useDeviceType } from "../../hooks/useDeviceType";
import { useQuery } from "@tanstack/react-query";
import { Award, Flame, Star, Leaf, Sprout, CircleCheck } from "lucide-react";
import { apiClient } from "../../lib/api";
import { dateKey, PeriodPicker } from "../goals/period";
import { JournalSection, limits } from "./JournalSection";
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
            <span className="rounded bg-slate-100 px-2">Chưa đạt chuẩn</span>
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
  const [kind, setKind] = useState<"good" | "bad">("good");
  const day = journal.data;
  if (mobile) {
    if (!day)
      return journal.isError ? (
        <button className="btn" onClick={() => journal.refetch()}>
          Chưa tải được nhật ký · Thử lại
        </button>
      ) : (
        <p>Đang tải nhật ký…</p>
      );
    return (
      <MobileJournal
        key={date}
        day={day}
        onDate={setDate}
        calendar={(selected, onSelect) => (
          <Calendar selected={selected} onSelect={onSelect} />
        )}
      />
    );
  }
  return (
    <div className="desk-journal">
      <section className="card desk-entries">
        <header>
          <PeriodPicker value={date} onChange={setDate} max={dateKey()} />
          {day && (
            <span
              className={
                "journal-state" + (day.isGoodQualified ? " qualified" : "")
              }
            >
              {day.isGoodQualified && <CircleCheck size={15} />}
              {date === dateKey() ? "Hôm nay · " : ""}
              {day.isDayComplete
                ? "Đã hoàn thiện"
                : day.isGoodQualified
                  ? "Đã giữ chuỗi"
                  : "Chưa giữ chuỗi"}
            </span>
          )}
        </header>
        {journal.isError && (
          <button onClick={() => journal.refetch()}>
            Chưa tải được nhật ký · Thử lại
          </button>
        )}
        {journal.isPending && <p>Đang tải nhật ký…</p>}
        {day && (
          <>
            <div
              className="journal-tabs"
              role="group"
              aria-label="Loại ghi chép"
            >
              {(["good", "bad"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  aria-pressed={kind === type}
                  onClick={() => setKind(type)}
                >
                  {type === "good" ? (
                    <Leaf size={18} aria-hidden="true" />
                  ) : (
                    <Sprout size={18} aria-hidden="true" />
                  )}
                  {type === "good" ? "Việc tốt" : "Cần cải thiện"}
                  <span>
                    {day[type].length}/{limits[type]}
                  </span>
                </button>
              ))}
            </div>
            {(["good", "bad"] as const).map((type) => (
              <div key={type} hidden={kind !== type}>
                <JournalSection key={date + type} day={day} type={type} />
              </div>
            ))}
          </>
        )}
      </section>
      <aside className="journal-summary">
        {day && (
          <section className="desk-streak">
            <dl>
              {[
                { label: "Điểm", value: day.stats.totalPoints, icon: Star },
                {
                  label: "Chuỗi",
                  value: day.stats.currentStreak + " ngày",
                  icon: Flame,
                },
                {
                  label: "Kỷ lục",
                  value: day.stats.longestStreak + " ngày",
                  icon: Award,
                },
              ].map(({ label, value, icon: Icon }) => (
                <div key={label}>
                  <dt>
                    <Icon size={15} />
                    {label}
                  </dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        <Calendar selected={date} onSelect={setDate} />
      </aside>
    </div>
  );
}
