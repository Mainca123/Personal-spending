import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Camera, Image as ImageIcon, Loader2, Scissors } from "lucide-react";
import { useDeviceType } from "../../hooks/useDeviceType";
import { usePeriod } from "../../lib/data";
import { monthKey, firstOpenMonth, money } from "../../lib/format";
import { AdaptiveDialog, Button, ErrorText, notify } from "../../components/ui";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { CategorySelect } from "../../components/ui/CategorySelect";
import { CurrencyInput } from "../../components/ui/CurrencyInput";
import { TimeWheelPicker } from "../../components/ui/TimeWheelPicker";
import { transactionResources, client, useData, useWrite } from "../../lib/data";
import { apiClient, useAuth } from "../../lib/api";
import { updateExpenseLists } from "./cache";
import { inputDate } from "../../lib/format";
import {
  compressReceiptImage,
  hasReceiptDetails,
} from "../../lib/receiptImage";
import { ReceiptDetailsEditor } from "./ReceiptDetailsBox";
import { MoveToGroupDialog } from "../groups/MoveToGroupDialog";
import {
  defaultGroupPeriod,
  GroupAssignToggle,
  type GroupAssignValue,
} from "../groups/GroupAssignToggle";
import {
  accountLabel,
  type Category,
  type Account,
  type ReceiptDetails,
  type ScannedReceipt,
  type Transaction,
} from "../../lib/types";
export function ExpenseForm({
  item,
  initialReceiptFile,
  showReceiptScan = false,
  close,
}: {
  item?: Transaction;
  initialReceiptFile?: File;
  showReceiptScan?: boolean;
  close: () => void;
}) {
  const cats = useData<Category[]>("/categories"),
    banks = useData<Account[]>("/banks/accounts");
  const [amount, setAmount] = useState(item ? String(item.amount) : "");
  const { mobile } = useDeviceType();
  const [category, setCategory] = useState(item?.categoryId ?? "");
  const [bankAccountId, setBankAccountId] = useState(
    item?.bankAccountId ?? "",
  );
  const [description, setDescription] = useState(item?.description ?? "");
  const [receiptDetails, setReceiptDetails] = useState<ReceiptDetails | null>(
    item?.receiptDetails ?? null,
  );
  const [source, setSource] = useState<"manual" | "receipt_scan">(
    item?.source === "receipt_scan" ? "receipt_scan" : "manual",
  );
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<Error | null>(null);
  const [scanNotice, setScanNotice] = useState("");
  const [movingToGroup, setMovingToGroup] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmGroupForm, setConfirmGroupForm] = useState<FormData | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const startedInitialScan = useRef(false);
  const user = useAuth((s) => s.session?.user.id);
  const initialLocal = inputDate(
    item ? new Date(item.transactionDate) : new Date(),
  );
  const [initialDate, initialTime] = initialLocal.split("T");
  const [groupAssign, setGroupAssign] = useState<GroupAssignValue>(() => ({
    enabled: false,
    groupId: "",
    groupName: "",
    period: defaultGroupPeriod(initialTime),
    splitMemberIds: [],
  }));
  const [groupReady, setGroupReady] = useState(true);
  const [initialHour, initialMinute] = initialTime.split(":");
  const [datePart, setDatePart] = useState(initialDate);
  const [hour, setHour] = useState(initialHour);
  const [minute, setMinute] = useState(initialMinute);
  const [timePart, setTimePart] = useState(initialTime);
  async function handleReceiptFile(file?: File) {
    if (!file) return;
    setScanning(true);
    setScanError(null);
    setScanNotice("");
    try {
      const image = await compressReceiptImage(file);
      const scanned = await apiClient.post<ScannedReceipt>(
        "/transactions/scan-receipt",
        { image },
      );
      if (scanned.amount > 0) setAmount(String(scanned.amount));
      if (scanned.description) setDescription(scanned.description);
      if (scanned.categoryId) setCategory(scanned.categoryId);
      if (scanned.transactionDate) {
        const [d, t] = scanned.transactionDate.split("T");
        if (d && d >= firstOpenMonth() + "-01") {
          setDatePart(d);
          if (t && /^\d{2}:\d{2}$/.test(t)) {
            const [h, m] = t.split(":");
            setHour(h);
            setMinute(m);
            setTimePart(t);
          }
        }
      }
      setReceiptDetails(scanned.receiptDetails);
      setSource("receipt_scan");
      const itemCount = scanned.receiptDetails?.items?.length ?? 0;
      setScanNotice(
        itemCount > 0
          ? `Đã quét hóa đơn (${itemCount} món đã lưu ẩn vào chi tiết). Kiểm tra lại rồi bấm Lưu.`
          : "Đã điền thông tin từ hóa đơn. Kiểm tra lại rồi bấm Lưu.",
      );
    } catch (err) {
      setScanError(
        err instanceof Error
          ? err
          : new Error("Không thể quét hóa đơn. Vui lòng thử lại."),
      );
    } finally {
      setScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }
  useEffect(() => {
    if (!initialReceiptFile || startedInitialScan.current) return;
    startedInitialScan.current = true;
    void handleReceiptFile(initialReceiptFile);
  }, [initialReceiptFile]);
  const save = useWrite(
    async (f: FormData): Promise<Transaction | null> => {
      const chosenDate = datePart || String(f.get("datePart"));
      const chosenTime = mobile ? hour + ":" + minute : timePart;
      const cleanedItems = hasReceiptDetails(receiptDetails)
        ? receiptDetails.items
            .filter((x) => x.name.trim().length > 0)
            .map((x) => ({
              name: x.name.trim(),
              ...(x.quantity && x.quantity !== 1
                ? { quantity: x.quantity }
                : {}),
              amount: Math.round(x.amount),
            }))
        : [];
      const totalNum = Number(amount);
      if (!Number.isFinite(totalNum) || totalNum <= 0) {
        throw new Error("Vui lòng nhập số tiền hợp lệ.");
      }
      if (!item && groupAssign.enabled) {
        if (!groupAssign.groupId) throw new Error("Vui lòng chọn nhóm chi tiêu.");
        if (!groupAssign.splitMemberIds.length) {
          throw new Error("Chọn ít nhất 1 người cùng chịu khoản chi.");
        }
        const itemsNote = cleanedItems.length
          ? cleanedItems
              .map((x) =>
                x.quantity && x.quantity > 1
                  ? `${x.name} x${x.quantity} (${money(x.amount)})`
                  : `${x.name} (${money(x.amount)})`,
              )
              .join(", ")
          : "";
        const content = (
          description.trim() ||
          receiptDetails?.merchant?.trim() ||
          "Khoản chi nhóm"
        ).slice(0, 200);
        await apiClient.post(`/groups/${groupAssign.groupId}/expenses`, {
          expenseDate: chosenDate,
          period: groupAssign.period,
          content,
          amount: Math.round(totalNum),
          splitMemberIds: groupAssign.splitMemberIds,
          notes: (itemsNote || receiptDetails?.note?.trim() || "").slice(0, 500),
        });
        void client.invalidateQueries({ queryKey: ["groups"] });
        void client.invalidateQueries({
          queryKey: ["group", groupAssign.groupId],
        });
        notify(`Đã lưu thẳng vào nhóm “${groupAssign.groupName || "nhóm"}”.`);
        return null;
      }
      if (cleanedItems.length > 0) {
        const itemsSum = cleanedItems.reduce((s, x) => s + x.amount, 0);
        if (itemsSum !== totalNum) {
          throw new Error(
            `Tổng các món nhỏ (${money(itemsSum)}) phải bằng tổng khoản chi (${money(totalNum)}).`,
          );
        }
      }
      const cleanedDetails = hasReceiptDetails(receiptDetails)
        ? {
            ...(receiptDetails.merchant?.trim()
              ? { merchant: receiptDetails.merchant.trim() }
              : {}),
            items: cleanedItems,
            ...(receiptDetails.note?.trim()
              ? { note: receiptDetails.note.trim() }
              : {}),
          }
        : null;
      const body = {
        amount: totalNum,
        direction: "out" as const,
        categoryId: category || f.get("categoryId"),
        bankAccountId: bankAccountId || (item ? null : undefined),
        description: description.trim(),
        receiptDetails: cleanedDetails,
        ...(!item ? { source } : {}),
        transactionDate: new Date(`${chosenDate}T${chosenTime}`).toISOString(),
      };
      return item
        ? apiClient.patch<Transaction>("/transactions/" + item.id, body)
        : apiClient.post<Transaction>("/transactions", body);
    },
    close,
    transactionResources,
    (saved) => {
      if (user && saved?.id && saved.transactionDate) {
        updateExpenseLists(user, item, saved);
        usePeriod.setState({
          month: monthKey(new Date(saved.transactionDate)),
        });
      }
    },
  );
  const remove = useWrite(
    () => apiClient.delete("/transactions/" + item!.id),
    close,
    transactionResources,
    () => {
      if (user && item) updateExpenseLists(user, item);
    },
  );
  const busy = save.isPending || remove.isPending || scanning;
  if (item && movingToGroup) {
    return (
      <MoveToGroupDialog
        item={item}
        close={() => setMovingToGroup(false)}
        moved={() => {
          setMovingToGroup(false);
          close();
        }}
      />
    );
  }
  if (item && confirmDelete) {
    return (
      <ConfirmDialog
        title="Xóa khoản chi"
        message={
          <p>
            Bạn có chắc muốn xóa khoản chi{" "}
            <strong>{money(item.amount)}</strong>
            {item.description ? ` (${item.description})` : ""}?
          </p>
        }
        warning="Thao tác này không thể hoàn tác. Báo cáo và ngân sách tháng sẽ được tính lại."
        confirmLabel="Xóa khoản chi"
        danger
        pending={remove.isPending}
        error={remove.error}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => remove.mutate()}
      />
    );
  }
  if (!item && confirmGroupForm) {
    const amt = Math.round(Number(amount) || 0);
    const cnt = groupAssign.splitMemberIds.length;
    return (
      <ConfirmDialog
        title="Lưu thẳng vào nhóm"
        message={
          <p>
            Ghi <strong>{money(amt)}</strong> vào nhóm{" "}
            <strong>“{groupAssign.groupName || "nhóm"}”</strong> (chia{" "}
            <strong>{cnt}</strong> người, mỗi người ~
            {cnt > 0 ? money(Math.round(amt / cnt)) : "0đ"}).
          </p>
        }
        warning="Khoản này sẽ đẩy thẳng vào nhóm và KHÔNG ghi vào sổ cá nhân."
        confirmLabel="Lưu vào nhóm"
        pending={save.isPending}
        error={save.error}
        onClose={() => setConfirmGroupForm(null)}
        onConfirm={() => save.mutate(confirmGroupForm)}
      />
    );
  }
  return (
    <AdaptiveDialog
      title={item ? "Sửa khoản chi" : "Ghi khoản chi"}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form
        className="expense-entry"
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          if (!item && groupAssign.enabled) {
            setConfirmGroupForm(formData);
            return;
          }
          save.mutate(formData);
        }}
      >
        <div className={mobile ? "pocket-fields" : "contents"}>
          {!item && showReceiptScan && (
            <div className="receipt-scan-bar">
              {scanning ? (
                <div className="receipt-scan-btn" aria-live="polite">
                  <Loader2 size={17} className="spin" />
                  <span>Đang đọc &amp; phân tích hóa đơn…</span>
                </div>
              ) : (
                <div className="receipt-scan-actions">
                  <label
                    className={"receipt-scan-btn" + (busy ? " disabled" : "")}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="sr-only-file"
                      disabled={busy}
                      onChange={(e) => {
                        const file = e.currentTarget.files?.[0];
                        e.currentTarget.value = "";
                        void handleReceiptFile(file);
                      }}
                    />
                    <Camera size={17} aria-hidden="true" />
                    <span>Chụp hóa đơn</span>
                  </label>
                  <label
                    className={"receipt-scan-btn" + (busy ? " disabled" : "")}
                  >
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only-file"
                      disabled={busy}
                      onChange={(e) => {
                        const file = e.currentTarget.files?.[0];
                        e.currentTarget.value = "";
                        void handleReceiptFile(file);
                      }}
                    />
                    <ImageIcon size={17} aria-hidden="true" />
                    <span>Chọn ảnh</span>
                  </label>
                </div>
              )}
              {scanNotice && (
                <small className="receipt-scan-ok">{scanNotice}</small>
              )}
              <ErrorText error={scanError} />
            </div>
          )}
          <CurrencyInput
            autoFocus={!mobile}
            value={amount}
            onChange={setAmount}
            quick
          />
          {cats.data?.length === 0 ? (
            <Link className="btn" to="/budgets?tab=categories" onClick={close}>
              Tạo danh mục chi đầu tiên
            </Link>
          ) : (
            <div className="field-group">
              <span className="field-label">Danh mục chi</span>
              <CategorySelect
                name="categoryId"
                categories={cats.data ?? []}
                value={category}
                onChange={setCategory}
                placeholder="Chọn danh mục"
                required={!(!item && groupAssign.enabled)}
                disabled={busy}
                ariaLabel="Danh mục chi"
              />
              {cats.isLoading && <small>Đang tải…</small>}
              {cats.isError && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => cats.refetch()}
                >
                  Thử tải lại danh mục
                </button>
              )}
            </div>
          )}
          <label>
            Nguồn thanh toán
            <select
              name="bankAccountId"
              value={bankAccountId}
              disabled={busy || banks.isLoading}
              onChange={(e) => setBankAccountId(e.target.value)}
            >
              <option value="">Tiền mặt</option>
              {bankAccountId &&
                !(banks.data ?? []).some((a) => a.id === bankAccountId) && (
                  <option value={bankAccountId}>
                    {banks.isLoading
                      ? "Đang tải tài khoản đã chọn…"
                      : "Tài khoản ngân hàng hiện tại"}
                  </option>
                )}
              {banks.data?.map((a) => (
                <option key={a.id} value={a.id}>
                  {accountLabel(a)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Ghi chú
            <input
              name="description"
              placeholder="Ví dụ: Cơm trưa"
              value={description}
              onChange={(e) => setDescription(e.currentTarget.value)}
              maxLength={500}
            />
          </label>
          <ReceiptDetailsEditor
            details={receiptDetails}
            totalAmount={Number(amount) || 0}
            onChange={setReceiptDetails}
            onSyncTotal={(nextTotal) => setAmount(String(nextTotal))}
            disabled={busy}
          />
          {!item && (
            <GroupAssignToggle
              month={(datePart || initialDate).slice(0, 7)}
              value={groupAssign}
              onChange={setGroupAssign}
              onReadyChange={setGroupReady}
              disabled={busy}
            />
          )}
          <div className="field-group">
            <span className="field-label">
              {mobile ? "Ngày giờ (24h)" : "Ngày và giờ chi"}
            </span>
            <div className="tw-row">
              <input
                name="datePart"
                aria-label="Ngày chi"
                min={firstOpenMonth() + "-01"}
                type="date"
                required
                value={datePart}
                onChange={(e) => setDatePart(e.currentTarget.value)}
                className="tw-date"
              />
              {mobile ? (
                <TimeWheelPicker
                  hour={hour}
                  minute={minute}
                  onChange={(h, m) => {
                    setHour(h);
                    setMinute(m);
                    setTimePart(`${h}:${m}`);
                  }}
                />
              ) : (
                <input
                  type="time"
                  required
                  aria-label="Giờ chi"
                  name="timePart"
                  value={timePart}
                  onChange={(e) => {
                    const val = e.currentTarget.value;
                    setTimePart(val);
                    const [h, m] = val.split(":");
                    if (h && m) {
                      setHour(h);
                      setMinute(m);
                    }
                  }}
                />
              )}
            </div>
          </div>
          <ErrorText
            error={save.error || remove.error || cats.error || banks.error}
          />
        </div>
        <Button
          className="primary"
          type="submit"
          disabled={
            busy ||
            (!item && groupAssign.enabled
              ? !groupAssign.groupId ||
                !groupAssign.splitMemberIds.length ||
                !groupReady
              : !category)
          }
        >
          {!item && groupAssign.enabled ? "Lưu vào nhóm" : "Lưu khoản chi"}
        </Button>
        {item && item.direction === "out" && item.status !== "cancelled" && (
          <Button
            type="button"
            disabled={busy}
            onClick={() => setMovingToGroup(true)}
          >
            <Scissors size={15} aria-hidden="true" /> Tách sang nhóm
          </Button>
        )}
        {item && (
          <Button
            className="danger"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
          >
            Xóa khoản chi
          </Button>
        )}
      </form>
    </AdaptiveDialog>
  );
}
