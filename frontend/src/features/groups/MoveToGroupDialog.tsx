import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Scissors } from "lucide-react";
import { Avatar } from "../../components/Avatar";
import {
  AdaptiveDialog,
  Button,
  Empty,
  ErrorText,
  notify,
} from "../../components/ui";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { CurrencyInput } from "../../components/ui/CurrencyInput";
import { apiClient, useAuth } from "../../lib/api";
import {
  client,
  refreshResources,
  transactionResources,
} from "../../lib/data";
import { inputDate, money } from "../../lib/format";
import type { Transaction } from "../../lib/types";
import {
  defaultGroupPeriod,
  type GroupMembersResponse,
} from "./GroupAssignToggle";
import {
  GROUP_PERIODS,
  type GroupPeriod,
  type GroupsOverview,
} from "./types";
import "./groups.css";

export function MoveToGroupDialog({
  item,
  close,
  moved,
}: {
  item: Transaction;
  close: () => void;
  moved: () => void;
}) {
  const userId = useAuth((s) => s.session?.user.id);
  const local = inputDate(new Date(item.transactionDate));
  const [txDate, txTime] = local.split("T");
  const receiptItems = useMemo(
    () =>
      Array.isArray(item.receiptDetails?.items)
        ? item.receiptDetails!.items
        : [],
    [item.receiptDetails],
  );
  const hasItems = receiptItems.length > 0;

  const [mode, setMode] = useState<"items" | "amount">(
    hasItems ? "items" : "amount",
  );
  const [selectedIndexes, setSelectedIndexes] = useState<number[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [transferAmount, setTransferAmount] = useState("");
  const [expenseDate, setExpenseDate] = useState(txDate);
  const [period, setPeriod] = useState<GroupPeriod>(() =>
    defaultGroupPeriod(txTime),
  );
  const [content, setContent] = useState(
    (item.description && item.description !== item.trackingCode
      ? item.description
      : item.receiptDetails?.merchant) || "Khoản chi chung",
  );
  const [notes, setNotes] = useState("");
  const [splitIds, setSplitIds] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const lastGroupIdRef = useRef<string>("");
  const idempotencyKeyRef = useRef<string>(
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `move-${item.id}-${Date.now()}`,
  );

  const targetMonth = expenseDate.slice(0, 7) || txDate.slice(0, 7);

  const groupsQuery = useQuery({
    queryKey: ["groups", userId],
    queryFn: () => apiClient.get<GroupsOverview>("/groups"),
    enabled: Boolean(userId),
  });
  const groups = groupsQuery.data?.groups ?? [];
  const activeGroupId =
    selectedGroupId || (groups.length === 1 ? groups[0].id : "");

  const detailQuery = useQuery({
    queryKey: ["group-members", activeGroupId, targetMonth, userId],
    queryFn: () =>
      apiClient.get<GroupMembersResponse>(
        `/groups/${activeGroupId}/members?month=${targetMonth}`,
      ),
    enabled: Boolean(activeGroupId && userId),
  });

  const members = detailQuery.data?.members ?? [];
  const groupMonthClosed = Boolean(detailQuery.data?.closed);

  // L06: Only default-select all members when the chosen GROUP actually changes,
  // never when changing month/date! Keep valid selections intact across months.
  useEffect(() => {
    if (!detailQuery.data) return;
    const validIds = detailQuery.data.members.map((m) => m.id);
    if (lastGroupIdRef.current !== detailQuery.data.group.id) {
      lastGroupIdRef.current = detailQuery.data.group.id;
      setSplitIds(validIds);
    } else {
      setSplitIds((prev) => {
        const filtered = prev.filter((id) => validIds.includes(id));
        return filtered.length === prev.length ? prev : filtered;
      });
    }
  }, [detailQuery.data]);

  const itemsSum = useMemo(
    () =>
      selectedIndexes.reduce(
        (sum, idx) => sum + Math.round(Number(receiptItems[idx]?.amount || 0)),
        0,
      ),
    [receiptItems, selectedIndexes],
  );

  const toggleItem = (idx: number) => {
    setSelectedIndexes((prev) => {
      const next = prev.includes(idx)
        ? prev.filter((i) => i !== idx)
        : [...prev, idx].sort((a, b) => a - b);
      if (next.length) {
        const names = next
          .map((i) => receiptItems[i]?.name?.trim())
          .filter(Boolean)
          .join(", ");
        if (names) setContent(names.slice(0, 200));
      }
      return next;
    });
  };

  const numericTransfer =
    mode === "items" ? itemsSum : Math.round(Number(transferAmount) || 0);
  const overLimit = numericTransfer > item.amount;
  const remaining = Math.max(0, item.amount - numericTransfer);
  const perPerson =
    numericTransfer > 0 && splitIds.length > 0
      ? Math.round(numericTransfer / splitIds.length)
      : 0;
  const halfAmount = Math.floor(item.amount / 2);

  const toggleMember = (memberId: string) =>
    setSplitIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId],
    );

  const submit = useMutation({
    mutationFn: () => {
      if (!activeGroupId) throw new Error("Vui lòng chọn nhóm.");
      if (groupMonthClosed)
        throw new Error("Tháng đã chọn trong nhóm đã quyết toán và khóa.");
      if (mode === "items" && !selectedIndexes.length)
        throw new Error("Vui lòng tick ít nhất 1 món để tách sang nhóm.");
      if (numericTransfer <= 0)
        throw new Error("Vui lòng nhập số tiền cần tách sang nhóm.");
      if (overLimit)
        throw new Error("Số tiền tách không được vượt quá khoản chi gốc.");
      if (!splitIds.length)
        throw new Error("Chọn ít nhất 1 người cùng chịu khoản chi.");
      return apiClient.post<{
        groupId: string;
        transferAmount: number;
        remainingAmount: number;
        deletedPersonal: boolean;
      }>(`/transactions/${item.id}/move-to-group`, {
        groupId: activeGroupId,
        transferAmount: numericTransfer,
        expenseDate,
        period,
        content: content.trim() || "Khoản chi chung",
        splitMemberIds: splitIds,
        ...(mode === "items" ? { selectedItemIndexes: selectedIndexes } : {}),
        expectedAmount: item.amount,
        expectedItemsCount: receiptItems.length,
        idempotencyKey: idempotencyKeyRef.current,
        notes: notes.trim(),
      });
    },
    onSuccess: (res) => {
      const targetName =
        groups.find((g) => g.id === res.groupId)?.name ?? "nhóm";
      void refreshResources(transactionResources);
      void client.invalidateQueries({ queryKey: ["groups"] });
      void client.invalidateQueries({ queryKey: ["group", res.groupId] });
      notify(
        res.deletedPersonal
          ? `Đã chuyển toàn bộ ${money(res.transferAmount)} sang “${targetName}”.`
          : `Đã tách ${money(res.transferAmount)} sang “${targetName}” (còn lại ${money(res.remainingAmount)}).`,
      );
      moved();
    },
  });

  const busy = submit.isPending;
  const activeGroupName =
    groups.find((g) => g.id === activeGroupId)?.name ?? "nhóm";

  if (confirming) {
    const selectedMemberNames = members
      .filter((m) => splitIds.includes(m.id))
      .map((m) => m.fullName)
      .join(", ");
    return (
      <ConfirmDialog
        title="Xác nhận tách sang nhóm"
        message={
          <div className="grid gap-1">
            <p>
              Tách <strong>{money(numericTransfer)}</strong> sang nhóm{" "}
              <strong>“{activeGroupName}”</strong> (
              {splitIds.length} người, mỗi người ~{money(perPerson)}).
            </p>
            {selectedMemberNames && (
              <small className="muted">Người chịu tiền: {selectedMemberNames}</small>
            )}
            {mode === "items" && selectedIndexes.length > 0 && (
              <small className="muted">
                Chuyển {selectedIndexes.length}/{receiptItems.length} món trên
                hóa đơn sang nhóm.
              </small>
            )}
          </div>
        }
        warning={
          remaining === 0
            ? "Bạn đang chuyển TOÀN BỘ số tiền → khoản chi này sẽ bị gỡ khỏi sổ cá nhân."
            : `Khoản chi cá nhân sẽ giảm từ ${money(item.amount)} còn ${money(remaining)}. Nếu tháng bên nhóm đang chờ xác nhận quyết toán, các xác nhận cũ sẽ bị hủy.`
        }
        confirmLabel="Xác nhận tách"
        pending={submit.isPending}
        error={submit.error}
        onClose={() => setConfirming(false)}
        onConfirm={() => submit.mutate()}
      />
    );
  }

  return (
    <AdaptiveDialog
      title="Tách sang nhóm"
      onClose={() => {
        if (!busy) close();
      }}
    >
      <ErrorText error={groupsQuery.error || detailQuery.error} />
      {groupsQuery.isLoading ? (
        <Empty>Đang tải danh sách nhóm…</Empty>
      ) : !groups.length ? (
        <div className="grid gap-3">
          <Empty>Bạn chưa tham gia nhóm chi tiêu nào.</Empty>
          <Link className="btn primary" to="/groups" onClick={close}>
            Tới Nhóm chi tiêu
          </Link>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (
              !activeGroupId ||
              groupMonthClosed ||
              (mode === "items" && !selectedIndexes.length) ||
              numericTransfer <= 0 ||
              overLimit ||
              !splitIds.length
            ) {
              return;
            }
            setConfirming(true);
          }}
        >
          <fieldset disabled={busy} className="grid gap-3">
            <div className="move-summary-box">
              <small>Khoản chi cá nhân hiện tại</small>
              <strong>{money(item.amount)}</strong>
            </div>

            {groups.length > 1 && (
              <label>
                Chọn nhóm nhận khoản chi
                <select
                  value={activeGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                  required
                >
                  <option value="">— Chọn nhóm —</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.memberCount} thành viên)
                    </option>
                  ))}
                </select>
              </label>
            )}

            {activeGroupId && groups.length === 1 && (
              <div className="move-group-pill">
                Nhóm nhận: <strong>{groups[0].name}</strong>
              </div>
            )}

            {hasItems && (
              <div className="move-mode-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "items"}
                  onClick={() => setMode("items")}
                >
                  Tách theo món ({receiptItems.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "amount"}
                  onClick={() => setMode("amount")}
                >
                  Nhập số tiền
                </button>
              </div>
            )}

            {mode === "items" && hasItems ? (
              <div className="field-group">
                <div className="heading">
                  <span className="field-label">Chọn món chi cho nhóm</span>
                  <button
                    type="button"
                    className="pocket-link"
                    onClick={() => {
                      if (selectedIndexes.length === receiptItems.length) {
                        setSelectedIndexes([]);
                      } else {
                        const all = receiptItems.map((_, i) => i);
                        setSelectedIndexes(all);
                      }
                    }}
                  >
                    {selectedIndexes.length === receiptItems.length
                      ? "Bỏ chọn"
                      : "Chọn tất cả"}
                  </button>
                </div>
                <div className="receipt-split-list">
                  {receiptItems.map((it, idx) => {
                    const checked = selectedIndexes.includes(idx);
                    return (
                      <label
                        key={`${idx}-${it.name}`}
                        className={
                          "receipt-split-row" + (checked ? " active" : "")
                        }
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleItem(idx)}
                        />
                        <span className="receipt-split-name">
                          {it.name}
                          {it.quantity && it.quantity > 1
                            ? ` ×${it.quantity}`
                            : ""}
                        </span>
                        <strong>{money(it.amount)}</strong>
                      </label>
                    );
                  })}
                </div>
                {numericTransfer > 0 && !overLimit && (
                  <small
                    className={remaining === 0 ? "move-warn" : "split-preview"}
                  >
                    {remaining === 0
                      ? `Chuyển toàn bộ ${money(numericTransfer)} → bỏ khoản này khỏi sổ cá nhân.`
                      : `Sang nhóm ${money(numericTransfer)} · Còn lại sổ cá nhân ${money(remaining)}`}
                  </small>
                )}
                {overLimit && (
                  <small className="move-error">
                    Tổng các món chọn ({money(numericTransfer)}) vượt quá khoản
                    chi gốc ({money(item.amount)}).
                  </small>
                )}
              </div>
            ) : (
              <div className="field-group">
                <CurrencyInput
                  label="Số tiền tách sang nhóm (đ)"
                  value={transferAmount}
                  onChange={setTransferAmount}
                />
                <div className="move-quick-chips">
                  {halfAmount > 0 && (
                    <button
                      type="button"
                      onClick={() => setTransferAmount(String(halfAmount))}
                    >
                      Một nửa ({money(halfAmount)})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTransferAmount(String(item.amount))}
                  >
                    Toàn bộ ({money(item.amount)})
                  </button>
                </div>
                {hasItems && numericTransfer > 0 && remaining > 0 && (
                  <small className="muted">
                    Tách theo số tiền sẽ giữ nguyên danh sách món cũ trên hóa
                    đơn cá nhân.
                  </small>
                )}
                {numericTransfer > 0 && !overLimit && (
                  <small
                    className={remaining === 0 ? "move-warn" : "split-preview"}
                  >
                    {remaining === 0
                      ? "Chuyển toàn bộ → bỏ khoản này khỏi sổ cá nhân."
                      : `Còn lại trong sổ cá nhân: ${money(remaining)}`}
                  </small>
                )}
                {overLimit && (
                  <small className="move-error">
                    Vượt quá số tiền gốc ({money(item.amount)}).
                  </small>
                )}
              </div>
            )}

            <label>
              Nội dung trong nhóm
              <input
                value={content}
                onChange={(e) => setContent(e.target.value)}
                maxLength={200}
                required
              />
            </label>

            <label>
              Ngày
              <input
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                required
              />
            </label>

            {groupMonthClosed && (
              <small className="move-error">
                Tháng {targetMonth.slice(5)}/{targetMonth.slice(0, 4)} của nhóm
                đã quyết toán và khóa. Chọn ngày khác hoặc nhờ trưởng nhóm mở
                lại tháng.
              </small>
            )}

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

            {activeGroupId && detailQuery.isLoading && (
              <small>Đang tải thành viên nhóm…</small>
            )}

            {members.length > 0 && (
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
                        onClick={() => toggleMember(m.id)}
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
                {perPerson > 0 && !overLimit && (
                  <small className="split-preview">
                    Chia đều {splitIds.length} người → mỗi người chịu ~
                    {money(perPerson)}
                  </small>
                )}
              </div>
            )}

            <label>
              Ghi chú (tùy chọn)
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={500}
              />
            </label>

            <ErrorText error={submit.error} />
            <Button
              type="submit"
              className="primary"
              disabled={
                !activeGroupId ||
                groupMonthClosed ||
                (mode === "items" && !selectedIndexes.length) ||
                numericTransfer <= 0 ||
                overLimit ||
                !splitIds.length ||
                detailQuery.isLoading
              }
            >
              <Scissors size={16} aria-hidden="true" />
              {submit.isPending ? "Đang tách…" : "Xác nhận tách sang nhóm"}
            </Button>
          </fieldset>
        </form>
      )}
    </AdaptiveDialog>
  );
}
