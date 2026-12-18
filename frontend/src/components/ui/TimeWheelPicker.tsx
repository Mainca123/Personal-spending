import {
  type CSSProperties,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Clock } from "lucide-react";

const ITEM_HEIGHT = 44;
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, i) =>
  String(i).padStart(2, "0"),
);

function indexAt(el: HTMLDivElement, items: string[]) {
  return Math.max(
    0,
    Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_HEIGHT)),
  );
}

function WheelColumn({
  items,
  value,
  label,
  wheel,
  onSelect,
}: {
  items: string[];
  value: string;
  label: string;
  wheel: RefObject<HTMLDivElement | null>;
  onSelect: () => void;
}) {
  const drag = useRef({ active: false, startY: 0, startTop: 0, moved: false });
  const selectedIdx = Math.max(0, items.indexOf(value));

  useLayoutEffect(() => {
    const el = wheel.current;
    // Leave native touch momentum alone when a scroll event updated the value.
    if (el && indexAt(el, items) !== selectedIdx)
      el.scrollTop = selectedIdx * ITEM_HEIGHT;
  }, [items, selectedIdx, wheel]);

  function select(idx: number) {
    const el = wheel.current;
    if (!el) return;
    el.scrollTop = idx * ITEM_HEIGHT;
    onSelect();
  }

  return (
    <div className="tw-col-wrap">
      <div className="tw-col-label">{label}</div>
      <div
        ref={wheel}
        className="tw-wheel"
        role="listbox"
        aria-label={label}
        onScroll={onSelect}
        onKeyDown={(e) => {
          const target = (
            {
              ArrowUp: selectedIdx - 1,
              ArrowDown: selectedIdx + 1,
              Home: 0,
              End: items.length - 1,
            } as Record<string, number>
          )[e.key];
          if (target === undefined) return;
          e.preventDefault();
          if (target < 0 || target >= items.length) return;
          select(target);
          (e.currentTarget.children[target] as HTMLButtonElement).focus({
            preventScroll: true,
          });
        }}
        onPointerDown={(e) => {
          drag.current = {
            active: e.pointerType === "mouse" && e.button === 0,
            startY: e.clientY,
            startTop: e.currentTarget.scrollTop,
            moved: false,
          };
        }}
        onPointerMove={(e) => {
          if (!drag.current.active || !(e.buttons & 1)) return;
          const el = e.currentTarget;
          const dy = e.clientY - drag.current.startY;
          if (!drag.current.moved) {
            if (Math.abs(dy) <= 3) return;
            drag.current.moved = true;
            el.setPointerCapture(e.pointerId);
            el.classList.add("is-dragging");
          }
          el.scrollTop = drag.current.startTop - dy;
        }}
        onPointerUp={(e) => {
          if (!drag.current.active) return;
          drag.current.active = false;
          if (drag.current.moved) {
            const idx = indexAt(e.currentTarget, items);
            e.currentTarget.classList.remove("is-dragging");
            select(idx);
          }
        }}
        onPointerCancel={(e) => {
          drag.current.active = false;
          e.currentTarget.classList.remove("is-dragging");
        }}
      >
        {items.map((item, idx) => {
          const dist = Math.abs(idx - selectedIdx);
          const stateClass =
            dist === 0 ? "is-active" : dist === 1 ? "is-near" : "is-far";
          return (
            <button
              key={item}
              type="button"
              role="option"
              aria-selected={dist === 0}
              tabIndex={dist === 0 ? 0 : -1}
              className={`tw-item ${stateClass}`}
              onClick={(e) => {
                if (!drag.current.moved || e.detail === 0) select(idx);
              }}
            >
              {item}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TimeWheelPicker({
  hour,
  minute,
  timeZone,
  onChange,
}: {
  hour: string;
  minute: string;
  timeZone?: string;
  onChange: (hour: string, minute: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const hours = useRef<HTMLDivElement>(null);
  const minutes = useRef<HTMLDivElement>(null);

  // Both columns may scroll in the same frame. Read the pair atomically.
  function sync() {
    if (!hours.current || !minutes.current) return;
    const h = HOURS[indexAt(hours.current, HOURS)];
    const m = MINUTES[indexAt(minutes.current, MINUTES)];
    if (h !== hour || m !== minute) onChange(h, m);
  }
  function close() {
    sync();
    setOpen(false);
  }
  useLayoutEffect(() => {
    if (open) panel.current?.scrollIntoView({ block: "center" });
  }, [open]);

  const setNow = () => {
    const [h, m] = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .format(new Date())
      .split(":");
    if (hours.current) hours.current.scrollTop = Number(h) * ITEM_HEIGHT;
    if (minutes.current) minutes.current.scrollTop = Number(m) * ITEM_HEIGHT;
    onChange(h, m);
  };

  return (
    <div className="tw-root">
      <input type="hidden" name="hour" value={hour} />
      <input type="hidden" name="minute" value={minute} />
      <button
        type="button"
        className={`tw-trigger ${open ? "is-open" : ""}`}
        aria-expanded={open}
        aria-label="Chọn giờ 24h"
        onClick={open ? close : () => setOpen(true)}
      >
        <Clock size={15} className="tw-icon" />
        <span className="tw-value">
          {hour}:{minute}
        </span>
      </button>
      {open && (
        <div
          ref={panel}
          className="tw-panel"
          role="dialog"
          aria-label="Chọn giờ 24h"
        >
          <div className="tw-head">
            <span className="tw-title">Chọn giờ (24h)</span>
            <div className="tw-actions">
              <button type="button" className="tw-link" onClick={setNow}>
                Bây giờ
              </button>
              <button type="button" className="tw-done" onClick={close}>
                Xong
              </button>
            </div>
          </div>
          <div
            className="tw-stage"
            style={{ "--tw-step": ITEM_HEIGHT + "px" } as CSSProperties}
          >
            <div className="tw-highlight" aria-hidden="true" />
            <WheelColumn
              items={HOURS}
              value={hour}
              label="Giờ"
              wheel={hours}
              onSelect={sync}
            />
            <span className="tw-colon" aria-hidden="true">
              :
            </span>
            <WheelColumn
              items={MINUTES}
              value={minute}
              label="Phút"
              wheel={minutes}
              onSelect={sync}
            />
          </div>
        </div>
      )}
    </div>
  );
}
