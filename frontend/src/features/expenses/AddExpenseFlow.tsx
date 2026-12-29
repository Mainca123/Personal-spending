import { useRef, useState } from "react";
import { Camera, PenLine } from "lucide-react";
import { AdaptiveDialog } from "../../components/ui";
import { ExpenseForm } from "./ExpenseForm";

export function AddExpenseFlow({ close }: { close: () => void }) {
  const [mode, setMode] = useState<"choose" | "manual" | "receipt">("choose");
  const [receiptFile, setReceiptFile] = useState<File | undefined>();
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (mode === "manual") {
    return <ExpenseForm close={close} />;
  }

  if (mode === "receipt") {
    return (
      <ExpenseForm
        initialReceiptFile={receiptFile}
        showReceiptScan
        close={close}
      />
    );
  }

  return (
    <AdaptiveDialog title="Thêm khoản chi" onClose={close}>
      <div className="add-expense-choices">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            if (!file) return;
            setReceiptFile(file);
            setMode("receipt");
          }}
        />
        <button
          type="button"
          className="add-expense-choice"
          onClick={() => setMode("manual")}
        >
          <span className="add-expense-icon">
            <PenLine size={22} />
          </span>
          <span className="add-expense-copy">
            <strong>Ghi thủ công</strong>
            <small>Tự nhập số tiền, danh mục và ghi chú</small>
          </span>
        </button>
        <button
          type="button"
          className="add-expense-choice accent"
          onClick={() => fileInputRef.current?.click()}
        >
          <span className="add-expense-icon">
            <Camera size={22} />
          </span>
          <span className="add-expense-copy">
            <strong>Quét hóa đơn</strong>
            <small>Chụp hoặc chọn ảnh để tự điền tổng và các món nhỏ</small>
          </span>
        </button>
      </div>
    </AdaptiveDialog>
  );
}
