import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useIsMutating } from "@tanstack/react-query";
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Flame,
  Leaf,
  Pencil,
  Sprout,
} from "lucide-react";
import {
  FocusHero,
  FocusScreen,
  periodLabel,
} from "../../components/MobileFocus";
import { useData } from "../../lib/data";
import { dateKey, PeriodPicker } from "../goals/period";
import type { Item, Journal, Kind } from "./data";
import { JournalSection, limits } from "./JournalSection";

const kinds = ["good", "bad"] as const;
const names = { good: "Việc tốt", bad: "Điều cần cải thiện" };

export function MobileJournal({
  day,
  onDate,
  calendar,
}: {
  day: Journal;
  onDate: (date: string) => void;
  calendar: (date: string, select: (date: string) => void) => ReactNode;
}) {
  const [editor, setEditor] = useState<{ type: Kind; item?: Item }>();
  const [history, setHistory] = useState(false);
  const [message, setMessage] = useState("");
  const busy =
    useIsMutating({ mutationKey: ["write-reflection", day.date] }) > 0;
  const schedule = useData<{ enabled: boolean; time: string }>(
    "/reminders",
  ).data;
  const today = dateKey(),
    date = day.date;
  const parts = kinds.filter((k) => day[k].length > 0).length;
  const archived = date !== today;
  const next = day.good.length && day.bad.length < limits.bad ? "bad" : "good";
  const full = kinds.every((k) => day[k].length >= limits[k]);
  const headline =
    parts === 2
      ? "Đã hoàn tất"
      : parts
        ? "Đã ghi 1/2 phần"
        : "Chưa ghi nhật ký";
  const Status = parts === 2 ? CheckCircle2 : Flame;
  const [monthDay, setMonthDay] = useState(date);
  function write(type: Kind, item?: Item) {
    setMessage("");
    setEditor({ type, item });
  }
  function saved(text: string) {
    setMessage(text);
    setEditor(undefined);
  }
  function select(d: string) {
    setHistory(false);
    onDate(d);
  }
  return (
    <>
      <FocusHero
        label={periodLabel(date)}
        title={headline}
        subtitle={
          "Chuỗi " +
          day.stats.currentStreak +
          " ngày · Kỷ lục " +
          day.stats.longestStreak +
          " ngày"
        }
      />
      <div className="pocket-heading">
        <button
          className="pocket-link"
          onClick={() => {
            setMonthDay(date);
            setHistory(true);
          }}
        >
          <CalendarDays size={18} />
          Xem lại nhật ký
        </button>
        <Link to="/settings?tab=mail">
          <Bell size={16} />
          {schedule?.enabled
            ? "Nhắc lúc " + schedule.time.slice(0, 5)
            : "Đặt giờ nhắc"}
        </Link>
      </div>
      {archived && (
        <>
          <p className="muted">Nhật ký đã khóa · Chỉ xem</p>
          <button className="btn" onClick={() => onDate(today)}>
            Về hôm nay
          </button>
        </>
      )}
      {message && (
        <p className="journal-feedback" role="status">
          {message}
        </p>
      )}
      {kinds.map((k) => {
        const good = k === "good",
          rows = day[k],
          Icon = good ? Leaf : Sprout;
        return (
          <section className="card journal-block" key={k}>
            <div className="pocket-heading">
              <span
                className="pocket-symbol"
                data-tone={good ? "leaf" : "sprout"}
              >
                <Icon size={19} />
              </span>
              <h2>{names[k]}</h2>
              <small>
                {rows.length}/{limits[k]} mục
              </small>
            </div>
            {archived && !rows.length && <small>Không có ghi chép.</small>}
            {rows.map((item) =>
              archived ? (
                <div className="pocket-copy py-2" key={item.id}>
                  {item.content}
                  {item.improvementPlan && (
                    <small>Lần sau · {item.improvementPlan}</small>
                  )}
                </div>
              ) : (
                <button
                  key={item.id}
                  className="focus-open"
                  disabled={busy}
                  onClick={() => write(k, item)}
                >
                  <span className="pocket-copy">
                    {item.content}
                    {item.improvementPlan && (
                      <small>Lần sau · {item.improvementPlan}</small>
                    )}
                  </span>
                  <ChevronRight size={17} />
                </button>
              ),
            )}
            {!archived && !rows.length && (
              <button
                className={"journal-empty" + (good ? "" : " improve")}
                onClick={() => write(k)}
              >
                {good
                  ? "Điều gì khiến mình vui trong ngày?"
                  : "Lần sau mình sẽ làm gì khác?"}
                <Pencil size={18} />
              </button>
            )}
          </section>
        );
      })}
      {!archived && (
        <>
          <div className="journal-state">
            <Status size={20} />
            <small>
              {parts === 2
                ? "Đã ghi đủ cả hai phần."
                : day.good.length
                  ? "Đã giữ chuỗi. Ghi thêm một điều cần cải thiện để hoàn tất ngày."
                  : "Ghi một việc tốt để giữ chuỗi."}
            </small>
          </div>
          <div className="focus-dock">
            <button
              className="btn primary"
              disabled={full || busy}
              onClick={() => write(next)}
            >
              <Pencil size={19} />
              {full ? "Đã ghi đủ số mục" : "Viết nhật ký"}
            </button>
          </div>
        </>
      )}
      {!archived && editor && (
        <FocusScreen
          title={editor.item ? "Sửa ghi chép" : "Viết nhật ký"}
          close={() => setEditor(undefined)}
          busy={busy}
        >
          <div className="pocket-heading">
            <strong>{periodLabel(date)}</strong>
            <small>
              {day[editor.type].length}/{limits[editor.type]} mục
            </small>
          </div>
          {!editor.item && (
            <div className="focus-tabs">
              {kinds.map((k) => (
                <button
                  key={k}
                  aria-pressed={k === editor.type}
                  disabled={busy}
                  onClick={() => setEditor({ type: k })}
                >
                  {k === "good" ? names[k] : "Cần cải thiện"}
                </button>
              ))}
            </div>
          )}
          {kinds
            .filter((k) => !editor.item || editor.type === k)
            .map((k) => (
              <div key={k} className="journal-write" hidden={k !== editor.type}>
                <JournalSection
                  day={day}
                  type={k}
                  mobile={{ item: editor.item, onSaved: saved }}
                />
              </div>
            ))}
        </FocusScreen>
      )}
      {history && (
        <FocusScreen title="Lịch sử nhật ký" close={() => setHistory(false)}>
          <div className="card focus-stack">
            <strong>
              Chuỗi {day.stats.currentStreak} ngày · {day.stats.totalPoints}{" "}
              điểm
            </strong>
            <small>Kỷ lục {day.stats.longestStreak} ngày</small>
          </div>
          <PeriodPicker value={monthDay} onChange={setMonthDay} max={today} />
          {calendar(monthDay, select)}
          <button className="btn primary" onClick={() => select(monthDay)}>
            Xem ngày {monthDay.split("-").reverse().join("/")}
          </button>
          <button className="btn" onClick={() => select(today)}>
            Về hôm nay
          </button>
        </FocusScreen>
      )}
    </>
  );
}
