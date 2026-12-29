import { useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Plus,
  ReceiptText,
  Trash2,
} from "lucide-react";
import { currencyDigits, formatCurrencyInput, money } from "../../lib/format";
import { hasReceiptDetails, receiptSummaryLabel } from "../../lib/receiptImage";
import type { ReceiptDetails, ReceiptItem } from "../../lib/types";

function formatSignedItemAmount(amount: number): string {
  if (!amount) return "";
  const neg = amount < 0;
  const formatted = formatCurrencyInput(String(Math.abs(Math.round(amount))));
  return (neg ? "-" : "") + formatted;
}

function parseSignedItemAmount(raw: string): number {
  const trimmed = raw.trim();
  const neg = trimmed.startsWith("-");
  const digits = currencyDigits(trimmed);
  if (!digits) return 0;
  const val = Number(digits);
  return neg ? -val : val;
}

export function ReceiptDetailsContent({
  details,
}: {
  details: ReceiptDetails;
}) {
  const itemsSum = details.items.reduce((sum, item) => sum + item.amount, 0);
  return (
    <div className="receipt-panel">
      {details.merchant && (
        <div className="receipt-meta">
          <ReceiptText size={14} />
          <strong>{details.merchant}</strong>
        </div>
      )}
      {details.items.length > 0 && (
        <>
          <ul className="receipt-items-list">
            {details.items.map((item, idx) => (
              <li key={`${item.name}-${idx}`} className="receipt-item-row">
                <span className="receipt-item-name">
                  {item.name}
                  {item.quantity && item.quantity !== 1 && (
                    <small className="receipt-item-qty">×{item.quantity}</small>
                  )}
                </span>
                <span
                  className={
                    "receipt-item-amount" + (item.amount < 0 ? " discount" : "")
                  }
                >
                  {money(item.amount)}
                </span>
              </li>
            ))}
          </ul>
          <div className="receipt-items-total">
            <span>Tổng chi tiết</span>
            <strong>{money(itemsSum)}</strong>
          </div>
        </>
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
  totalAmount,
  onChange,
  onSyncTotal,
  disabled,
}: {
  details: ReceiptDetails | null;
  totalAmount: number;
  onChange: (next: ReceiptDetails | null) => void;
  onSyncTotal: (nextTotal: number) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!hasReceiptDetails(details) && !open) return null;

  const current: ReceiptDetails = details ?? { items: [] };
  const summary = receiptSummaryLabel(current);
  const itemsSum = current.items.reduce((sum, item) => sum + item.amount, 0);
  const hasItems = current.items.length > 0;
  const diff = totalAmount - itemsSum;
  const mismatch = hasItems && diff !== 0;

  const commitItems = (nextItems: ReceiptItem[]) => {
    if (!nextItems.length && !current.merchant && !current.note) {
      onChange(null);
      return;
    }
    onChange({ ...current, items: nextItems });
    if (nextItems.length > 0) {
      const nextSum = nextItems.reduce((sum, item) => sum + item.amount, 0);
      if (nextSum > 0) onSyncTotal(nextSum);
    }
  };

  const updateItem = (index: number, patch: Partial<ReceiptItem>) => {
    const nextItems = current.items.map((item, i) =>
      i === index ? { ...item, ...patch } : item,
    );
    commitItems(nextItems);
  };

  const removeItem = (index: number) => {
    commitItems(current.items.filter((_, i) => i !== index));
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
        className={"receipt-toggle" + (mismatch ? " warn" : "")}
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
                <div className="receipt-price-wrap">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label={`Giá món ${idx + 1}`}
                    placeholder="0"
                    value={formatSignedItemAmount(item.amount)}
                    disabled={disabled}
                    onChange={(e) =>
                      updateItem(idx, {
                        amount: parseSignedItemAmount(e.currentTarget.value),
                      })
                    }
                  />
                  <span className="receipt-price-unit" aria-hidden="true">
                    đ
                  </span>
                </div>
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

          {hasItems && (
            <div
              className={"receipt-sum-bar" + (mismatch ? " mismatch" : "")}
            >
              <span>Tổng các món:</span>
              <strong>{money(itemsSum)}</strong>
            </div>
          )}

          {mismatch && (
            <div className="receipt-mismatch-banner" role="alert">
              <AlertCircle size={15} />
              <span>
                Đang lệch {money(Math.abs(diff))} so với tổng lớn (
                {money(totalAmount)}).
              </span>
              {itemsSum > 0 && (
                <button
                  type="button"
                  className="receipt-sync-btn"
                  disabled={disabled}
                  onClick={() => onSyncTotal(itemsSum)}
                >
                  Cập nhật tổng = {money(itemsSum)}
                </button>
              )}
            </div>
          )}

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
