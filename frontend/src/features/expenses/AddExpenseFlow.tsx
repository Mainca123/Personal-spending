import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  PenLine,
  Users,
} from "lucide-react";
import { AdaptiveDialog, Button, Empty, ErrorText } from "../../components/ui";
import { apiClient, useAuth } from "../../lib/api";
import { client } from "../../lib/data";
import { dateKey } from "../../lib/format";
import { ExpenseForm } from "./ExpenseForm";
import { GroupExpenseDialog } from "../groups/GroupExpenseDialog";
import type { GroupMembersResponse } from "../groups/GroupAssignToggle";
import type { GroupsOverview } from "../groups/types";

export function AddExpenseFlow({ close }: { close: () => void }) {
  const [mode, setMode] = useState<
    "choose" | "receipt-source" | "manual" | "receipt" | "group"
  >("choose");
  const [receiptFile, setReceiptFile] = useState<File | undefined>();

  const pickFile = (file?: File) => {
    if (!file) return;
    setReceiptFile(file);
    setMode("receipt");
  };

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

  if (mode === "group") {
    return <GroupExpensePicker close={close} />;
  }

  if (mode === "receipt-source") {
    return (
      <AdaptiveDialog title="Quét hóa đơn" onClose={close}>
        <div className="add-expense-choices">
          <label className="add-expense-choice accent">
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only-file"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                pickFile(file);
              }}
            />
            <span className="add-expense-icon">
              <Camera size={22} />
            </span>
            <span className="add-expense-copy">
              <strong>Chụp ảnh bằng camera</strong>
              <small>Mở trực tiếp camera sau để chụp hóa đơn</small>
            </span>
          </label>
          <label className="add-expense-choice">
            <input
              type="file"
              accept="image/*"
              className="sr-only-file"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                pickFile(file);
              }}
            />
            <span className="add-expense-icon">
              <ImageIcon size={22} />
            </span>
            <span className="add-expense-copy">
              <strong>Chọn ảnh từ thư viện</strong>
              <small>Tải ảnh hóa đơn đã chụp sẵn trên máy</small>
            </span>
          </label>
          <button
            type="button"
            className="btn"
            onClick={() => setMode("choose")}
          >
            <ChevronLeft size={16} aria-hidden="true" /> Quay lại
          </button>
        </div>
      </AdaptiveDialog>
    );
  }

  return (
    <AdaptiveDialog title="Thêm khoản chi" onClose={close}>
      <div className="add-expense-choices">
        <button
          type="button"
          className="add-expense-choice accent"
          onClick={() => setMode("receipt-source")}
        >
          <span className="add-expense-icon">
            <Camera size={22} />
          </span>
          <span className="add-expense-copy">
            <strong>Quét hóa đơn</strong>
            <small>Chụp hoặc chọn ảnh để tự điền tổng và các món nhỏ</small>
          </span>
        </button>
        <button
          type="button"
          className="add-expense-choice"
          onClick={() => setMode("manual")}
        >
          <span className="add-expense-icon">
            <PenLine size={22} />
          </span>
          <span className="add-expense-copy">
            <strong>Ghi khoản chi cá nhân</strong>
            <small>Tự nhập số tiền, danh mục và ghi chú</small>
          </span>
        </button>
        <button
          type="button"
          className="add-expense-choice"
          onClick={() => setMode("group")}
        >
          <span className="add-expense-icon">
            <Users size={22} />
          </span>
          <span className="add-expense-copy">
            <strong>Ghi khoản chi nhóm</strong>
            <small>Chọn nhóm, người cùng chịu và tự chia tiền</small>
          </span>
        </button>
      </div>
    </AdaptiveDialog>
  );
}

function GroupExpensePicker({ close }: { close: () => void }) {
  const userId = useAuth((s) => s.session?.user.id);
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const todayStr = dateKey();
  const month = todayStr.slice(0, 7);

  const groupsQuery = useQuery({
    queryKey: ["groups", userId],
    queryFn: () => apiClient.get<GroupsOverview>("/groups"),
    enabled: Boolean(userId),
  });

  const groups = groupsQuery.data?.groups ?? [];
  const activeGroupId =
    selectedId ?? (groups.length === 1 ? groups[0].id : null);

  const detailQuery = useQuery({
    queryKey: ["group-members", activeGroupId, month, userId],
    queryFn: () =>
      apiClient.get<GroupMembersResponse>(
        `/groups/${activeGroupId}/members?month=${month}`,
      ),
    enabled: Boolean(activeGroupId && userId),
  });

  if (activeGroupId && detailQuery.data) {
    if (detailQuery.data.closed) {
      return (
        <AdaptiveDialog title="Không thể thêm khoản chi" onClose={close}>
          <p className="notice warning" role="status">
            Tháng {month.slice(5)}/{month.slice(0, 4)} của nhóm{" "}
            <strong>{detailQuery.data.group.name}</strong> đã quyết toán và
            khóa.
          </p>
          <Button onClick={() => setSelectedId(null)}>Chọn nhóm khác</Button>
        </AdaptiveDialog>
      );
    }
    return (
      <GroupExpenseDialog
        groupId={activeGroupId}
        members={detailQuery.data.members.map((m) => ({
          ...m,
          paid: 0,
          owed: 0,
          balance: 0,
          status: "Cân bằng" as const,
        }))}
        defaultDate={todayStr}
        close={close}
        saved={() => {
          void client.invalidateQueries({ queryKey: ["group", activeGroupId] });
          void client.invalidateQueries({ queryKey: ["groups"] });
          close();
        }}
      />
    );
  }

  return (
    <AdaptiveDialog title="Chọn nhóm chi tiêu" onClose={close}>
      <ErrorText error={groupsQuery.error || detailQuery.error} />
      {groupsQuery.isLoading || (activeGroupId && detailQuery.isLoading) ? (
        <Empty>Đang tải danh sách nhóm…</Empty>
      ) : !groups.length ? (
        <div className="grid gap-3">
          <Empty>Bạn chưa tham gia nhóm chi tiêu nào.</Empty>
          <Button
            className="primary"
            onClick={() => {
              close();
              navigate("/groups");
            }}
          >
            Tới Nhóm chi tiêu
          </Button>
        </div>
      ) : (
        <div className="pocket-list hub-list">
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              className="pocket-row"
              onClick={() => setSelectedId(g.id)}
            >
              <span className="pocket-symbol" data-tone="car">
                <Users size={19} />
              </span>
              <span className="pocket-copy">
                <strong>{g.name}</strong>
                <small>{g.memberCount} thành viên</small>
              </span>
              <ChevronRight size={17} />
            </button>
          ))}
        </div>
      )}
    </AdaptiveDialog>
  );
}
