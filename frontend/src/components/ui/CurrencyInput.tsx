import { Button } from "./index";
import { currencyDigits, formatCurrencyInput } from "../../lib/format";

export function CurrencyInput({
  value,
  onChange,
  label = "Số tiền (đ)",
  quick = false,
  autoFocus = false,
  required = true,
  readOnly = false,
}: {
  value: string;
  onChange: (digits: string) => void;
  label?: string;
  quick?: boolean;
  autoFocus?: boolean;
  required?: boolean;
  readOnly?: boolean;
}) {
  const amount = Number(value);
  const display = formatCurrencyInput(value);
  return (
    <>
      <label>
        {label}
        <input
          type="text"
          data-initial-focus={autoFocus || undefined}
          inputMode="numeric"
          value={display}
          required={required}
          readOnly={readOnly}
          ref={(input) => {
            input?.setCustomValidity(
              value && (!Number.isSafeInteger(amount) || amount < 1)
                ? "Vui lòng nhập số tiền nguyên dương trong giới hạn cho phép."
                : "",
            );
          }}
          onKeyDown={(e) => {
            const input = e.currentTarget;
            const pos = input.selectionStart ?? 0;
            if (input.selectionEnd !== pos) return;
            if (e.key === "Delete" && display[pos] === ".")
              input.setSelectionRange(pos, pos + 2);
            if (e.key === "Backspace" && display[pos - 1] === ".")
              input.setSelectionRange(pos - 2, pos);
          }}
          onChange={(e) => {
            const input = e.currentTarget;
            const right = input.value
              .slice(input.selectionStart ?? input.value.length)
              .replace(/\D/g, "").length;
            const next = currencyDigits(input.value);
            input.value = formatCurrencyInput(next);
            let caret = input.value.length;
            for (let left = right; left > 0 && caret > 0;) {
              if (input.value[--caret] !== ".") left--;
            }
            input.setSelectionRange(caret, caret);
            onChange(next);
          }}
        />
      </label>
      {quick && (
        <div className="chips currency-quick">
          {[10000, 50000, 100000].map((n) => (
            <Button
              key={n}
              disabled={!Number.isSafeInteger(amount + n)}
              onClick={() => onChange(String(amount + n))}
            >
              +{n / 1000}k
            </Button>
          ))}
          <Button
            disabled={!amount || !Number.isSafeInteger(amount * 1000)}
            onClick={() => onChange(value + "000")}
          >
            000
          </Button>
        </div>
      )}
    </>
  );
}
