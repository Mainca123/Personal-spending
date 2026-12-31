import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Check, Trash2 } from "lucide-react";
import { Avatar } from "../../components/Avatar";
import {
  AdaptiveDialog,
  Button,
  ErrorText,
  notify,
} from "../../components/ui";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { CurrencyInput } from "../../components/ui/CurrencyInput";
import { apiClient } from "../../lib/api";
import { money } from "../../lib/format";
import {
  GROUP_PERIODS,
  type GroupDetail,
  type GroupExpense,
  type GroupPeriod,
} from "./types";
import "./groups.css";

export function GroupExpenseDialog({
  groupId,
  members,
  expense,
  defaultDate,
  close,
  saved,
}: {
  groupId: string;
  members: GroupDetail["members"];
  expense?: GroupExpense;
  defaultDate: string;
  close: () => void;
  saved: () => void;
}) {
  const [expenseDate, setExpenseDate] = useState(
    expense?.expenseDate ?? defaultDate,
  );
  const [period, setPeriod] = useState<GroupPeriod>(
    expense?.period ?? "evening",
  );
  const [content, setContent] = useState(expense?.content ?? "");
  const [amount, setAmount] = useState(expense ? String(expense.amount) : "");
  const [notes, setNotes] = useState(expense?.notes ?? "");
  const [splitIds, setSplitIds] = useState<string[]>(
    expense ? expense.splits.map((s) => s.userId) : members.map((m) => m.id),
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  const numericAmount = Number(amount) || 0;
  const perPerson =
    numericAmount > 0 && splitIds.length > 0
      ? Math.round(numericAmount / splitIds.length)
      : 0;

  const toggle = (memberId: string) =>
    setSplitIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId],
    );

  const save = useMutation({
    mutationFn: () => {
      if (!splitIds.length)
        throw new Error("Chọn ít nhất 1 người cùng chịu khoản chi.");
      const body = {
        expenseDate,
        period,
        content: content.trim(),
        amount: Math.round(numericAmount),
        splitMemberIds: splitIds,
        notes: notes.trim(),
      };
      return expense
        ? apiClient.patch(`/groups/${groupId}/expenses/${expense.id}`, body)
        : apiClient.post(`/groups/${groupId}/expenses`, body);
    },
    onSuccess: () => {
      notify(
        expense ? "Đã cập nhật khoản chi nhóm." : "Đã thêm khoản chi nhóm.",
      );
      saved();
    },
  });

  const remove = useMutation({
    mutationFn: () =>
      apiClient.delete(`/groups/${groupId}/expenses/${expense!.id}`),
    onSuccess: () => {
      notify("Đã xóa khoản chi nhóm.");
      saved();
    },
  });

  const busy = save.isPending || remove.isPending;

  if (expense && confirmDelete) {
    return (
      <ConfirmDialog
        title="Xóa khoản chi nhóm"
        message={
          <p>
            Bạn có chắc muốn xóa khoản{" "}
            <strong>{expense.content}</strong> ({money(expense.amount)})?
          </p>
        }
        warning="Thao tác sẽ được ghi vào nhật ký và tự hủy các xác nhận quyết toán đang chờ của tháng này (nếu có)."
        confirmLabel="Xóa khoản chi"
        danger
        pending={remove.isPending}
        error={remove.error}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => remove.mutate()}
      />
    );
  }

  return (
    <AdaptiveDialog
      title={expense ? "Sửa khoản chi nhóm" : "Thêm khoản chi nhóm"}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <fieldset disabled={busy}>
          <label>
            Ngày
            <input
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              required
            />
          </label>
          <div className="field-group">
            <span className="field-label">Buổi</span>
            <div className="period-chips">
              {GROUP_PERIODS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  aria-pressed={period === p.value}
                  onClick={() => setPeriod(p.value)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <CurrencyInput
            label="Số tiền (đ)"
            value={amount}
            onChange={setAmount}
          />
          <label>
            Nội dung chi tiêu
            <input
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Ví dụ: Đi chợ, tiền điện, ăn lẩu…"
              maxLength={200}
              required
            />
          </label>
          <div className="field-group">
            <div className="heading">
              <span className="field-label">Chia cho ai?</span>
              <button
                type="button"
                className="pocket-link"
                onClick={() => setSplitIds(members.map((m) => m.id))}
              >
                Tất cả
              </button>
            </div>
            <div className="split-member-grid">
              {members.map((m) => {
                const selected = splitIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={"split-chip" + (selected ? " active" : "")}
                    aria-pressed={selected}
                    onClick={() => toggle(m.id)}
                  >
                    <Avatar name={m.fullName} url={m.avatarUrl} size={24} />
                    <span className="split-chip-name">{m.fullName}</span>
                    {selected && (
                      <Check
                        size={14}
                        className="split-chip-check"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
            {perPerson > 0 && (
              <small className="split-preview">
                Chia đều {splitIds.length} người → mỗi người chịu ~
                {money(perPerson)}
              </small>
            )}
          </div>
          <label>
            Ghi chú (tùy chọn)
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
            />
          </label>
          <ErrorText error={save.error || remove.error} />
          <Button type="submit" className="primary">
            {save.isPending ? "Đang lưu…" : "Lưu khoản chi"}
          </Button>
          {expense && (
            <Button
              type="button"
              className="danger"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={15} /> Xóa khoản chi
            </Button>
          )}
        </fieldset>
      </form>
    </AdaptiveDialog>
  );
}
