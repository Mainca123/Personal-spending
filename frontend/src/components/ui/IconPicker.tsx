import { useState } from "react";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import {
  CATEGORY_ICONS,
  CategoryIconBadge,
  getCategoryIconDef,
} from "../CategoryMark";

export function IconPicker({
  name = "icon",
  value,
  color,
  onChange,
  disabled,
}: {
  name?: string;
  value: string;
  color?: string;
  onChange: (iconId: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = getCategoryIconDef(value);

  return (
    <div className="icon-picker">
      <input type="hidden" name={name} value={value} />
      <button
        type="button"
        className="custom-select-trigger"
        disabled={disabled}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="custom-select-value">
          <CategoryIconBadge icon={selected.id} color={color} size="sm" />
          <span>{selected.label}</span>
        </span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {open && (
        <div
          className="icon-picker-grid"
          role="listbox"
          aria-label="Chọn biểu tượng danh mục"
        >
          {CATEGORY_ICONS.map((def) => {
            const active = def.id === value;
            return (
              <button
                key={def.id}
                type="button"
                role="option"
                aria-selected={active}
                className={"icon-picker-item" + (active ? " active" : "")}
                onClick={() => {
                  onChange(def.id);
                  setOpen(false);
                }}
              >
                <CategoryIconBadge icon={def.id} color={color} size="sm" />
                <span>{def.label}</span>
                {active && <Check size={12} className="icon-picker-check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
