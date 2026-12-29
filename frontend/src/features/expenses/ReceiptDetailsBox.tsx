import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, ReceiptText, Trash2 } from "lucide-react";
import { money } from "../../lib/format";
import { hasReceiptDetails, receiptSummaryLabel } from "../../lib/receiptImage";
import type { ReceiptDetails, ReceiptItem } from "../../lib/types";

export function ReceiptDetailsContent({
  details,
}: {
  details: ReceiptDetails;
}) {
  return (
    <div className="receipt-panel">
      {details.merchant && (
        <div className="receipt-meta">
          <ReceiptText size={14} />
          <strong>{details.merchant}</strong>
        </div>
      )}
      {details.items.length > 0 && (
        <ul className="receipt-items-list">
          {details.items.map((item, idx) => (
            <li key={`${item.name}-${idx}`} className="receipt-item-row">
              <span className="receipt-item-name">
                {item.name}
                {item.quantity && item.quantity !== 1 && (
                  <small className="receipt-item-qty">×{item.quantity}</small>
                )}
              </span>
              <span className="receipt-item-amount">{money(item.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      {details.note && <p className="receipt-note">{details.note}</p>}
    </div>
  );
}

export function ReceiptDetailsView({
  details,
  defaultOpen = false,
}: {
  details?: ReceiptDetails | null;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  if (!hasReceiptDetails(details)) return null;
  const summary = receiptSummaryLabel(details);
  return (
    <div className="receipt-collapsible">
      <button
        type="button"
        className="receipt-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <ReceiptText size={14} />
        <span>
          {open ? `Ẩn chi tiết (${summary})` : `Xem chi tiết (${summary})`}
        </span>
        {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {open && <ReceiptDetailsContent details={details} />}
    </div>
  );
}

export function ReceiptDetailsEditor({
  details,
  onChange,
  disabled,
}: {
  details: ReceiptDetails | null;
  onChange: (next: ReceiptDetails | null) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!hasReceiptDetails(details) && !open) return null;

  const current: ReceiptDetails = details ?? { items: [] };
  const summary = receiptSummaryLabel(current);

  const updateItem = (index: number, patch: Partial<ReceiptItem>) => {
    const nextItems = current.items.map((item, i) =>
      i === index ? { ...item, ...patch } : item,
    );
    onChange({ ...current, items: nextItems });
  };

  const removeItem = (index: number) => {
    const nextItems = current.items.filter((_, i) => i !== index);
    if (!nextItems.length && !current.merchant && !current.note) {
      onChange(null);
    } else {
      onChange({ ...current, items: nextItems });
    }
  };

  const addItem = () => {
    onChange({
      ...current,
      items: [...current.items, { name: "", amount: 0 }],
    });
  };

  return (
    <div className="receipt-collapsible receipt-editor-box">
      <button
        type="button"
        className="receipt-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <ReceiptText size={14} />
        <span>
          {open
            ? `Ẩn chi tiết hóa đơn (${summary})`
            : `Xem chi tiết hóa đơn (${summary}) · Đang ẩn`}
        </span>
        {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {open && (
        <div className="receipt-panel receipt-editor-panel">
          {current.merchant && (
            <small className="muted">Cửa hàng: {current.merchant}</small>
          )}
          <div className="receipt-editor-list">
            {current.items.map((item, idx) => (
              <div key={idx} className="receipt-editor-row">
                <input
                  type="text"
                  aria-label={`Tên món ${idx + 1}`}
                  placeholder="Tên món"
                  value={item.name}
                  maxLength={160}
                  disabled={disabled}
                  onChange={(e) =>
                    updateItem(idx, { name: e.currentTarget.value })
                  }
                />
                <input
                  type="number"
                  aria-label={`Giá món ${idx + 1}`}
                  placeholder="Giá (đ)"
                  min={0}
                  step={1000}
                  value={item.amount || ""}
                  disabled={disabled}
                  onChange={(e) =>
                    updateItem(idx, {
                      amount: Math.max(0, Math.round(Number(e.currentTarget.value) || 0)),
                    })
                  }
                />
                <button
                  type="button"
                  className="receipt-icon-btn"
                  aria-label={`Xóa món ${idx + 1}`}
                  disabled={disabled}
                  onClick={() => removeItem(idx)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
          <div className="receipt-editor-actions">
            <button
              type="button"
              className="receipt-mini-btn"
              disabled={disabled || current.items.length >= 50}
              onClick={addItem}
            >
              <Plus size={14} />
              <span>Thêm món</span>
            </button>
            <button
              type="button"
              className="receipt-mini-btn danger"
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                onChange(null);
              }}
            >
              Xóa chi tiết
            </button>
          </div>
          <label className="receipt-note-field">
            Ghi chú phụ hóa đơn
            <input
              type="text"
              placeholder="Ví dụ: Giảm giá 10%, VAT..."
              value={current.note ?? ""}
              maxLength={500}
              disabled={disabled}
              onChange={(e) =>
                onChange({ ...current, note: e.currentTarget.value })
              }
            />
          </label>
        </div>
      )}
    </div>
  );
}
