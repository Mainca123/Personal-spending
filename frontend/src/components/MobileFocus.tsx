import { useRef, useEffect, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { dateKey } from "../lib/format";
import "../styles/focus.css";

export function periodLabel(period: string) {
  if (period.length === 7)
    return "Tháng " + period.split("-").reverse().join("/");
  return period === dateKey()
    ? "Hôm nay, " + period.slice(5).split("-").reverse().join("/")
    : period.split("-").reverse().join("/");
}

export function FocusScreen({
  title,
  close,
  children,
  busy = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className="focus-screen"
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <button
          type="button"
          className="pocket-back"
          disabled={busy}
          aria-label="Quay lại"
          onClick={close}
        >
          <ChevronLeft size={22} />
        </button>
        <h2>{title}</h2>
      </header>
      {children}
    </dialog>
  );
}

export function FocusHero({
  label,
  title,
  subtitle,
  progress,
}: {
  label: string;
  title: ReactNode;
  subtitle: string;
  progress?: number;
}) {
  const journal = progress === undefined;
  return (
    <section className={"focus-hero" + (journal ? " journal-hero" : "")}>
      <svg
        viewBox="0 0 150 120"
        aria-hidden="true"
        preserveAspectRatio="xMaxYMid meet"
      >
        {journal ? (
          <>
            <circle cx="90" cy="53" r="39" fill="#90bda0" opacity=".21" />
            <path
              d="M108 82Q105 45 136 25M109 67Q109 39 101 31"
              fill="none"
              stroke="#add278"
              strokeWidth="2"
            />
            <path
              d="M109 55Q87 48 98 21Q116 34 109 55M117 50Q122 22 143 21Q140 44 117 50M107 68Q122 46 147 51Q136 72 107 68"
              fill="#bbde8b"
            />
            <path
              d="M24 53Q56 48 79 66Q94 50 126 54L133 92Q106 89 81 101Q56 88 25 94Z"
              fill="#78b7a4"
            />
            <path d="M30 46Q61 45 79 62L81 96Q58 82 30 88Z" fill="#fff3ce" />
            <path d="M79 62Q93 46 121 45L126 86Q100 85 81 96Z" fill="#f7dfac" />
            <path
              d="M38 56q19 0 32 9M38 65q16 0 32 8M38 74q13-1 23 4M88 65q10-9 25-10M89 74q9-8 25-10M90 81q9-6 18-7"
              fill="none"
              stroke="#c5985d"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <path d="M96 88l11-56 5-6 3 7-11 54-6 9Z" fill="#ee9565" />
            <path d="M96 88l8-1-6 9Z" fill="#ffc890" />
            <path
              d="M47 22v12m-6-6h12m15-14v8m-4-4h8"
              stroke="#d1fb98"
              strokeWidth="2"
            />
          </>
        ) : (
          <>
            <circle cx="63" cy="45" r="20" fill="#d1fb98" />
            <path d="M2 98L59 55l42 34 54-47v78H0Z" fill="#4d927c" />
            <path d="M10 120L100 43l57 45v32" fill="#83bfa4" />
            <path d="M100 43L73 120h83V88Z" fill="#397e68" />
            <path d="M77 64l23-21 17 14-12-4-6 8-5-6Z" fill="#e3f2d7" />
            <path d="M100 44V13" stroke="#ffedba" strokeWidth="2" />
            <path d="M101 14q10-6 27 0l-7 6 5 7q-14-5-25 0Z" fill="#ffab70" />
            <path
              d="M-4 104Q39 75 90 91Q120 99 156 76V122H-4Z"
              fill="#246652"
            />
            <path
              d="M21 32q4-1 7 3 2-5 7-6M39 18q4 0 6 3 1-4 6-4"
              fill="none"
              stroke="#daf5d3"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </>
        )}
      </svg>
      <div>
        <small>{label}</small>
        <h2 aria-live="polite">{title}</h2>
        <small>{subtitle}</small>
      </div>
      {!journal && (
        <progress aria-label="Tiến độ mục tiêu" max={100} value={progress} />
      )}
    </section>
  );
}
