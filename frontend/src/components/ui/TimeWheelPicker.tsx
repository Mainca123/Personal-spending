import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";

const ITEM_HEIGHT = 36;
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

function WheelColumn({
  items,
  value,
  label,
  onChange,
}: {
  items: string[];
  value: string;
  label: string;
  onChange: (next: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ active: boolean; startY: number; startTop: number; moved: boolean }>({
    active: false,
    startY: 0,
    startTop: 0,
    moved: false,
  });
  const selectedIdx = Math.max(0, items.indexOf(value));

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = selectedIdx * ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - target) > 1) {
      el.scrollTop = target;
    }
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || drag.current.active) return;
    const currentIdx = Math.round(el.scrollTop / ITEM_HEIGHT);
    if (currentIdx !== selectedIdx) {
      el.scrollTo({ top: selectedIdx * ITEM_HEIGHT, behavior: "smooth" });
    }
  }, [selectedIdx]);

  const handleScroll = () => {
    const el = ref.current;
    if (!el) return;
    const idx = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_HEIGHT)));
    const next = items[idx];
    if (next && next !== value) onChange(next);
  };

  return (
    <div className="tw-col-wrap">
      <div className="tw-col-label">{label}</div>
      <div
        ref={ref}
        className="tw-wheel"
        role="listbox"
        aria-label={label}
        onScroll={handleScroll}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") return;
          const el = ref.current;
          if (!el) return;
          drag.current = { active: true, startY: e.clientY, startTop: el.scrollTop, moved: false };
          el.setPointerCapture(e.pointerId);
          el.classList.add("is-dragging");
        }}
        onPointerMove={(e) => {
          if (!drag.current.active || !ref.current) return;
          const dy = e.clientY - drag.current.startY;
          if (Math.abs(dy) > 3) drag.current.moved = true;
          ref.current.scrollTop = drag.current.startTop - dy;
        }}
        onPointerUp={(e) => {
          if (!drag.current.active || !ref.current) return;
          const el = ref.current;
          const wasMoved = drag.current.moved;
          drag.current.active = false;
          el.classList.remove("is-dragging");
          if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
          if (wasMoved) {
            const idx = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_HEIGHT)));
            el.scrollTo({ top: idx * ITEM_HEIGHT, behavior: "smooth" });
            if (items[idx] !== value) onChange(items[idx]);
          }
        }}
        onPointerCancel={() => {
          drag.current.active = false;
          ref.current?.classList.remove("is-dragging");
        }}
      >
        {items.map((item, idx) => {
          const dist = Math.abs(idx - selectedIdx);
          const stateClass = dist === 0 ? "is-active" : dist === 1 ? "is-near" : "is-far";
          return (
            <button
              key={item}
              type="button"
              role="option"
              aria-selected={dist === 0}
              className={`tw-item ${stateClass}`}
              onClick={() => {
                if (drag.current.moved) {
                  drag.current.moved = false;
                  return;
                }
                onChange(item);
                ref.current?.scrollTo({ top: idx * ITEM_HEIGHT, behavior: "smooth" });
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
  onChange,
}: {
  hour: string;
  minute: string;
  onChange: (hour: string, minute: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (open) panel.current?.scrollIntoView({ block: "center" });
  }, [open]);

  const setNow = () => {
    const now = new Date();
    onChange(
      String(now.getHours()).padStart(2, "0"),
      String(now.getMinutes()).padStart(2, "0"),
    );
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
        onClick={() => setOpen((v) => !v)}
      >
        <Clock size={15} className="tw-icon" />
        <span className="tw-value">
          {hour} : {minute}
        </span>
      </button>
      {open && (
        <div ref={panel} className="tw-panel" role="dialog" aria-label="Chọn giờ 24h">
          <div className="tw-head">
            <span className="tw-title">Chọn giờ (24h)</span>
            <div className="tw-actions">
              <button type="button" className="tw-link" onClick={setNow}>
                Bây giờ
              </button>
              <button type="button" className="tw-done" onClick={() => setOpen(false)}>
                Xong
              </button>
            </div>
          </div>
          <div className="tw-stage">
            <div className="tw-highlight" aria-hidden="true" />
            <WheelColumn
              items={HOURS}
              value={hour}
              label="Giờ"
              onChange={(h) => onChange(h, minute)}
            />
            <span className="tw-colon" aria-hidden="true">
              :
            </span>
            <WheelColumn
              items={MINUTES}
              value={minute}
              label="Phút"
              onChange={(m) => onChange(hour, m)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
