import { Link } from "react-router-dom";
import { Flame } from "lucide-react";
import { dateKey } from "../../../lib/format";
import { useJournal } from "../../reflections/data";

export function TodayReflectionWidget() {
  const journal = useJournal(dateKey());
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="text-lg font-semibold">Việc tốt hôm nay</h2>
      {journal.isPending ? (
        <p>Đang tải nhật ký…</p>
      ) : journal.isError ? (
        <button onClick={() => journal.refetch()}>
          Chưa tải được · Thử lại
        </button>
      ) : (
        <>
          <p className="flex flex-wrap items-center gap-2 font-medium">
            <Flame size={19} className="text-amber-600" />
            Chuỗi {journal.data.stats.currentStreak} ngày ·{" "}
            {journal.data.stats.totalPoints} điểm
          </p>
          <p>
            Việc tốt: {journal.data.good.length}/5 · Cải thiện:{" "}
            {journal.data.bad.length}/2
          </p>
        </>
      )}
      <Link
        className="inline-flex min-h-11 items-center rounded-lg bg-teal-700 px-3 text-white"
        to="/reflections"
      >
        + Ghi nhanh việc tốt
      </Link>
    </section>
  );
}
