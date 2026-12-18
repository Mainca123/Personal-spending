import { ChevronLeft, ChevronRight } from "lucide-react";

import { dateKey } from "../../lib/format";
export { dateKey };

export function PeriodPicker({
  value,
  onChange,
  max,
}: {
  value: string;
  onChange: (value: string) => void;
  max?: string;
}) {
  const monthOnly = value.length === 7;
  const today = dateKey().slice(0, value.length);
  function step(delta: number) {
    const date = new Date((monthOnly ? value + "-01" : value) + "T12:00:00Z");
    if (monthOnly) date.setUTCMonth(date.getUTCMonth() + delta);
    else date.setUTCDate(date.getUTCDate() + delta);
    onChange(date.toISOString().slice(0, value.length));
  }
  return (
    <div className="goal-period flex flex-wrap items-center gap-1 text-sm">
      <button
        type="button"
        className="grid size-11 place-items-center"
        aria-label="Kỳ trước"
        onClick={() => step(-1)}
      >
        <ChevronLeft size={18} />
      </button>
      <input
        className="min-h-11 min-w-0 w-auto max-w-full rounded-lg border border-slate-200 px-2 text-base"
        aria-label={monthOnly ? "Chọn tháng" : "Chọn ngày"}
        type={monthOnly ? "month" : "date"}
        value={value}
        max={max}
        onChange={(e) => {
          const next = e.target.value;
          if (next && e.target.validity.valid) onChange(next);
        }}
      />
      <button
        type="button"
        className="grid size-11 place-items-center disabled:opacity-30"
        aria-label="Kỳ sau"
        disabled={!!max && value >= max}
        onClick={() => step(1)}
      >
        <ChevronRight size={18} />
      </button>
      {value !== today && (
        <button
          type="button"
          className="min-h-11 px-2 text-teal-700"
          onClick={() => onChange(today)}
        >
          {monthOnly ? "Tháng này" : "Hôm nay"}
        </button>
      )}
    </div>
  );
}
