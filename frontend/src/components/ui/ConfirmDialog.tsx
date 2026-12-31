import type { ReactNode } from "react";
import { AdaptiveDialog, Button, ErrorText } from "./index";

export function ConfirmDialog({
  title,
  message,
  warning,
  confirmLabel = "Xác nhận",
  cancelLabel = "Hủy",
  danger = false,
  pending = false,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  message: ReactNode;
  warning?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  pending?: boolean;
  error?: Error | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <AdaptiveDialog
      title={title}
      onClose={() => {
        if (!pending) onClose();
      }}
    >
      <div className="grid gap-3">
        <div>{message}</div>
        {warning && (
          <p className="notice warning" role="status">
            {warning}
          </p>
        )}
        <ErrorText error={error ?? null} />
        <div className="chips">
          <Button type="button" disabled={pending} onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            className={danger ? "danger" : "primary"}
            disabled={pending}
            onClick={onConfirm}
          >
            {pending ? "Đang xử lý…" : confirmLabel}
          </Button>
        </div>
      </div>
    </AdaptiveDialog>
  );
}
