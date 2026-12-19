import { useEffect, useRef } from "react";
import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
} from "react";
import { X } from "lucide-react";
import { create } from "zustand";
import { useDeviceType } from "../../hooks/useDeviceType";
export function Button({
  className = "",
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={"btn " + className} {...p} />;
}
export function Card({ className = "", ...p }: HTMLAttributes<HTMLElement>) {
  return <section className={"card " + className} {...p} />;
}
export function Badge({
  className = "",
  ...p
}: HTMLAttributes<HTMLSpanElement>) {
  return <span className={"badge " + className} {...p} />;
}
export function Input(p: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} />;
}
export function ProgressBar({
  value,
  className = "",
}: {
  value: number;
  className?: string;
}) {
  return (
    <progress
      className={className}
      max={100}
      value={Math.min(100, Math.max(value, 0))}
      aria-label="Tiến độ"
    />
  );
}
type DialogProps = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  open?: boolean;
};
function Dialog({
  title,
  onClose,
  children,
  open = true,
  sheet = false,
}: DialogProps & { sheet?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (open && el) {
      el.showModal();
      el.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    }
    return () => el?.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={sheet ? "sheet" : ""}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="heading">
        <h2>{title}</h2>
        <Button aria-label="Đóng" onClick={onClose}>
          <X size={18} />
        </Button>
      </div>
      {children}
    </dialog>
  );
}
export const Modal = (p: DialogProps) => <Dialog {...p} />;
export const BottomSheet = (p: DialogProps) => <Dialog {...p} sheet />;
export function AdaptiveDialog(p: DialogProps) {
  return useDeviceType().mobile ? <BottomSheet {...p} /> : <Modal {...p} />;
}
const useNotice = create(() => ({ message: "", seq: 0, dismissOnAction: false }));
export function notify(message: string, { dismissOnAction = false } = {}) {
  useNotice.setState((s) => ({ message, seq: s.seq + 1, dismissOnAction }));
}
export function Toast() {
  const { message, seq, dismissOnAction } = useNotice();
  useEffect(() => {
    if (!message) return;
    const hide = () => useNotice.setState({ message: "" });
    const timer = setTimeout(hide, 4500);
    if (dismissOnAction) {
      window.addEventListener("pointerdown", hide);
      window.addEventListener("keydown", hide);
    }
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", hide);
      window.removeEventListener("keydown", hide);
    };
  }, [seq, message, dismissOnAction]);
  return (
    <div role="status" className={message ? "toast" : ""}>
      {message}
    </div>
  );
}
export const ErrorText = ({ error }: { error: Error | null }) =>
  error ? (
    <p role="alert" className="error">
      {error.message}
    </p>
  ) : null;
export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
