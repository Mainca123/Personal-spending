import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronUp, Layers } from "lucide-react";
import { CategoryMark } from "../CategoryMark";
import type { Category } from "../../lib/types";

export function CategorySelect({
  categories,
  value,
  onChange,
  name,
  placeholder = "Chọn danh mục",
  emptyLabel,
  required = false,
  disabled = false,
  ariaLabel = "Chọn danh mục",
  className = "",
}: {
  categories: Category[];
  value: string;
  onChange: (categoryId: string) => void;
  name?: string;
  placeholder?: string;
  emptyLabel?: string;
  required?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = categories.find((c) => c.id === value);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className={"cat-select" + (className ? " " + className : "")}
    >
      {name && (
        <input
          type="hidden"
          name={name}
          value={value}
          required={required}
          readOnly
        />
      )}
      <button
        type="button"
        className="custom-select-trigger"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="custom-select-value">
          {selected ? (
            <>
              <CategoryMark category={selected} size="sm" />
              <span className="custom-select-text">{selected.name}</span>
            </>
          ) : (
            <>
              <span className="pocket-symbol sm muted-symbol" aria-hidden="true">
                <Layers size={15} />
              </span>
              <span className="custom-select-text muted">
                {emptyLabel ?? placeholder}
              </span>
            </>
          )}
        </span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      {open && (
        <div className="cat-select-menu" role="listbox" aria-label={ariaLabel}>
          {emptyLabel !== undefined && (
            <button
              type="button"
              role="option"
              aria-selected={value === ""}
              className={"cat-select-option" + (value === "" ? " active" : "")}
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
            >
              <span className="pocket-symbol sm muted-symbol" aria-hidden="true">
                <Layers size={15} />
              </span>
              <span className="cat-select-label">{emptyLabel}</span>
              {value === "" && <Check size={15} className="cat-select-check" />}
            </button>
          )}
          {categories.map((c) => {
            const active = c.id === value;
            return (
              <button
                key={c.id}
                type="button"
                role="option"
                aria-selected={active}
                className={"cat-select-option" + (active ? " active" : "")}
                onClick={() => {
                  onChange(c.id);
                  setOpen(false);
                }}
              >
                <CategoryMark category={c} size="sm" />
                <span className="cat-select-label">{c.name}</span>
                {active && <Check size={15} className="cat-select-check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
