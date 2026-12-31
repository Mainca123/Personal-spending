import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Crown,
  History,
  Link2,
  LockKeyhole,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import { Avatar } from "../../components/Avatar";
import { dayLabel } from "../../components/MobileFinance";
import {
  AdaptiveDialog,
  Button,
  Card,
  Empty,
  ErrorText,
  notify,
} from "../../components/ui";
import { CurrencyInput } from "../../components/ui/CurrencyInput";
import { apiClient, useAuth } from "../../lib/api";
import { client } from "../../lib/data";
import { dateKey, dateTime, money } from "../../lib/format";
import {
  balanceText,
  GROUP_PERIODS,
  useGroupTitle,
  type GroupDetail,
  type GroupExpense,
  type GroupPeriod,
  type SearchUserResult,
} from "./types";
import "./groups.css";

type Tab = "expenses" | "settlement" | "members";

function formatMonthLabel(mk: string) {
  return `Tháng ${Number(mk.slice(5))}/${mk.slice(0, 4)}`;
}

export default function GroupDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const userId = useAuth((s) => s.session?.user.id);
  const [month, setMonth] = useState(() => dateKey().slice(0, 7));
  const [tab, setTab] = useState<Tab>("expenses");
  const [editing, setEditing] = useState<GroupExpense | "new" | null>(null);
  const [inviting, setInviting] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [deletingGroup, setDeletingGroup] = useState(false);
  const [removingMember, setRemovingMember] = useState<GroupDetail["members"][number] | null>(null);
  const [showAudit, setShowAudit] = useState(false);

  const queryKey = ["group", id, month, userId];
  const query = useQuery({
    queryKey,
    queryFn: () => apiClient.get<GroupDetail>(`/groups/${id}?month=${month}`),
    enabled: Boolean(id && userId),
  });

  const refreshAll = () => {
    void client.invalidateQueries({ queryKey: ["group", id] });
    void client.invalidateQueries({ queryKey: ["groups"] });
  };

  const confirmMonth = useMutation({
    mutationFn: () =>
      apiClient.post<{ closed: boolean; confirmationsCount: number }>(
        `/groups/${id}/settlements/confirm`,
        {
          monthKey: month,
          expectedFingerprint: query.data!.settlement.fingerprint,
        },
      ),
    onSuccess: (res) => {
      client.setQueryData<GroupDetail>(queryKey, (old) =>
        old
          ? {
              ...old,
              settlement: {
                ...old.settlement,
                closed: res.closed,
                myConfirmed: true,
              },
            }
          : old,
      );
      refreshAll();
      notify(
        res.closed
          ? "Đủ xác nhận! Tháng đã được chốt và khóa."
          : "Đã ghi nhận xác nhận quyết toán của bạn.",
      );
    },
    onError: () => {
      refreshAll();
    },
  });

  const approveReq = useMutation({
    mutationFn: (inviteId: string) =>
      apiClient.post(`/groups/${id}/invites/${inviteId}/approve`, {}),
    onSuccess: () => {
      refreshAll();
      notify("Đã duyệt thành viên vào nhóm.");
    },
  });

  const declineReq = useMutation({
    mutationFn: (inviteId: string) =>
      apiClient.post(`/groups/${id}/invites/${inviteId}/decline`, {}),
    onSuccess: () => {
      refreshAll();
      notify("Đã từ chối yêu cầu.");
    },
  });

  const data = query.data;
  useEffect(() => {
    useGroupTitle.setState({ title: data?.group.name ?? "" });
    return () => {
      useGroupTitle.setState({ title: "" });
    };
  }, [data?.group.name]);
  const groupsByDay = useMemo(() => {
    const map = new Map<string, { total: number; items: GroupExpense[] }>();
    for (const e of data?.expenses ?? []) {
      const entry = map.get(e.expenseDate) ?? { total: 0, items: [] };
      entry.total += e.amount;
      entry.items.push(e);
      map.set(e.expenseDate, entry);
    }
    return Array.from(map.entries());
  }, [data?.expenses]);

  if (query.isLoading) return <Empty>Đang tải nhóm…</Empty>;
  if (query.error || !data) return <ErrorText error={query.error} />;

  const { group, summary, settlement, members } = data;
  const isOwner = group.myRole === "owner";
  const todayStr = dateKey();

  return (
    <div className="group-detail">
      <h1 className="group-page-heading">{group.name}</h1>

      <section className={"pocket-hero group-hero" + (settlement.closed ? " closed" : "")}>
        <div className="group-hero-top">
          <label className="group-hero-month">
            <CalendarDays size={14} aria-hidden="true" />
            <span>{formatMonthLabel(month)}</span>
            <ChevronDown size={14} aria-hidden="true" />
            <select
              aria-label="Chọn tháng"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            >
              {data.months.map((mk) => (
                <option key={mk} value={mk}>
                  {formatMonthLabel(mk)}
                </option>
              ))}
            </select>
          </label>
          <span className={"group-status-pill" + (settlement.closed ? " locked" : "")}>
            {settlement.closed ? (
              <>
                <LockKeyhole size={12} /> Đã quyết toán
              </>
            ) : settlement.confirmations.length > 0 ? (
              `Chờ chốt ${settlement.confirmations.length}/${settlement.totalMembers}`
            ) : (
              "Đang mở"
            )}
          </span>
        </div>
        <div className="group-hero-main">
          <div className="group-hero-col">
            <span className="group-hero-label">
              {summary.myBalance > 0
                ? "Bạn được nhận"
                : summary.myBalance < 0
                  ? "Bạn cần trả"
                  : "Bạn cân bằng"}
            </span>
            <strong className="group-hero-amount">
              {summary.myBalance === 0
                ? "0đ"
                : (summary.myBalance > 0 ? "+" : "−") + money(Math.abs(summary.myBalance))}
            </strong>
          </div>
          <div className="group-hero-col end">
            <span className="group-hero-label">Tổng nhóm</span>
            <b className="group-hero-total">{money(summary.totalSpent)}</b>
          </div>
        </div>
        <div className="group-hero-foot">
          <span>
            Đã chi <b>{money(summary.myPaid)}</b>
          </span>
          <span>
            Chịu <b>{money(summary.myOwed)}</b>
          </span>
        </div>
      </section>

      <div className="group-tabs" role="tablist" aria-label="Mục trong nhóm">
        {(
          [
            ["expenses", `Chi tiêu (${summary.expenseCount})`],
            ["settlement", "Quyết toán"],
            [
              "members",
              `Thành viên${data.pendingApprovals.length ? ` (${data.pendingApprovals.length}!)` : ` (${members.length})`}`,
            ],
          ] as Array<[Tab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <ErrorText error={confirmMonth.error || approveReq.error || declineReq.error} />

      {tab === "expenses" && (
        <div className="group-expenses-pane">
          <div className="groups-section-head">
            <h2 className="hub-label">Khoản chi</h2>
            {!settlement.closed && (
              <button
                type="button"
                className="groups-create-btn"
                onClick={() => setEditing("new")}
              >
                <Plus size={14} aria-hidden="true" />
                Thêm khoản chi
              </button>
            )}
          </div>
          {settlement.closed && (
            <p className="notice safe" role="status">
              <LockKeyhole size={15} /> Tháng này đã quyết toán và khóa chỉnh sửa.
            </p>
          )}
          {!groupsByDay.length && (
            <Card>
              <Empty>Chưa có khoản chi chung nào trong tháng này.</Empty>
            </Card>
          )}
          <div className="pocket-ledger group-ledger">
            {groupsByDay.map(([day, groupDay]) => (
              <section
                key={day}
                className="pocket-group"
                data-today={day === todayStr ? "true" : undefined}
              >
                <h2>
                  <span className="ledger-day">
                    <span>{dayLabel(day)}</span>
                    <strong>Tổng chi {money(groupDay.total)}</strong>
                  </span>
                </h2>
                <div className="pocket-list">
                  {groupDay.items.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      className="pocket-row group-expense-row"
                      onClick={() => {
                        if (e.canEdit) setEditing(e);
                      }}
                      aria-label={`${e.content} ${money(e.amount)}`}
                    >
                      <Avatar name={e.payerName} url={e.payerAvatar} size={38} />
                      <span className="pocket-copy">
                        <strong>{e.content}</strong>
                        <small>
                          {e.payerName} · {e.periodLabel} · Chia: {e.splitLabel}
                        </small>
                        {e.notes && <small className="muted">{e.notes}</small>}
                      </span>
                      <span className="group-exp-right">
                        <strong className="pocket-price">{money(e.amount)}</strong>
                        {e.canEdit && <ChevronRight size={15} className="muted" />}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}

      {tab === "settlement" && (
        <div className="grid gap-3">
          <section className="pocket-group">
            <h2 className="hub-label">Cân đối thành viên · {formatMonthLabel(month)}</h2>
            <div className="pocket-list hub-list">
              {members.map((m) => {
                const bt = balanceText(m.balance);
                const confirmed = settlement.confirmations.some((c) => c.userId === m.id);
                return (
                  <div key={m.id} className="pocket-row">
                    <Avatar name={m.fullName} url={m.avatarUrl} size={38} />
                    <span className="pocket-copy">
                      <strong className="member-name-row">
                        {m.fullName}
                        {m.role === "owner" && (
                          <span className="owner-crown" title="Trưởng nhóm" aria-label="Trưởng nhóm">
                            <Crown size={13} aria-hidden="true" />
                          </span>
                        )}
                        {confirmed && (
                          <CheckCircle2
                            size={14}
                            className="inline-check"
                            aria-label="Đã xác nhận"
                          />
                        )}
                      </strong>
                      <small>
                        Chi {money(m.paid)} · Chịu {money(m.owed)}
                      </small>
                    </span>
                    <div className={"group-balance " + bt.cls}>
                      <small>{bt.label}</small>
                      <strong>
                        {m.balance === 0
                          ? "0đ"
                          : (m.balance > 0 ? "+" : "−") + money(Math.abs(m.balance))}
                      </strong>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <Card className="grid gap-3">
            <strong>Quyết toán {formatMonthLabel(month)}</strong>
            {settlement.closed ? (
              <>
                <p className="notice safe" role="status">
                  <CheckCircle2 size={16} /> Đủ {settlement.totalMembers}/{settlement.totalMembers} xác nhận · Tháng đã khóa.
                </p>
                {isOwner && (
                  <Button type="button" onClick={() => setReopening(true)}>
                    <RefreshCw size={15} /> Mở lại tháng
                  </Button>
                )}
              </>
            ) : !settlement.past ? (
              <small className="muted">
                Chỉ có thể chốt quyết toán sau khi tháng này kết thúc.
              </small>
            ) : !summary.expenseCount ? (
              <small className="muted">Tháng này chưa có khoản chi để quyết toán.</small>
            ) : (
              <>
                <small className="muted">
                  Đã xác nhận: {settlement.confirmations.length}/{settlement.totalMembers} thành viên.
                  Mỗi người chỉ xác nhận 1 lần. Mọi sửa đổi khoản chi sẽ hủy các xác nhận cũ để kiểm tra lại.
                </small>
                {confirmMonth.error && <ErrorText error={confirmMonth.error} />}
                {settlement.myConfirmed ? (
                  <p className="notice safe" role="status">
                    <CheckCircle2 size={16} /> Bạn đã xác nhận tháng này
                    {(() => {
                      const mine = settlement.confirmations.find((c) => c.userId === userId);
                      return mine?.at ? ` (${mine.at})` : "";
                    })()}
                    . Đang chờ thành viên khác.
                  </p>
                ) : (
                  <Button
                    className="primary"
                    disabled={confirmMonth.isPending}
                    onClick={() => confirmMonth.mutate()}
                  >
                    {confirmMonth.isPending
                      ? "Đang xác nhận…"
                      : "Xác nhận quyết toán tháng"}
                  </Button>
                )}
              </>
            )}
          </Card>

          <Card>
            <button
              type="button"
              className="pocket-row audit-toggle"
              aria-expanded={showAudit}
              onClick={() => setShowAudit((v) => !v)}
            >
              <span className="pocket-symbol" data-tone="book">
                <History size={18} />
              </span>
              <span className="pocket-copy">
                <strong>Nhật ký hoạt động</strong>
                <small>{data.auditLogs.length} bản ghi gần nhất</small>
              </span>
              <ChevronRight size={17} />
            </button>
            {showAudit && (
              <ul className="audit-list">
                {data.auditLogs.map((a) => (
                  <li key={a.id}>
                    <strong>{a.action}</strong> · {a.actorName}
                    <small>
                      {dateTime(a.createdAt)}
                      {a.note ? ` · ${a.note}` : ""}
                    </small>
                  </li>
                ))}
                {!data.auditLogs.length && (
                  <li>
                    <small className="muted">Chưa có hoạt động nào.</small>
                  </li>
                )}
              </ul>
            )}
          </Card>
        </div>
      )}

      {tab === "members" && (
        <div className="grid gap-3">
          {isOwner && data.pendingApprovals.length > 0 && (
            <section className="pocket-group">
              <h2 className="hub-label">Yêu cầu chờ duyệt</h2>
              <div className="pocket-list hub-list">
                {data.pendingApprovals.map((req) => (
                  <div key={req.id} className="pocket-row">
                    <Avatar name={req.fullName} url={req.avatarUrl} size={38} />
                    <span className="pocket-copy">
                      <strong>{req.fullName}</strong>
                      <small>{req.handle ? `@${req.handle}` : "Xin vào qua link"}</small>
                    </span>
                    <div className="chips">
                      <Button
                        aria-label="Từ chối"
                        disabled={approveReq.isPending || declineReq.isPending}
                        onClick={() => declineReq.mutate(req.id)}
                      >
                        <X size={15} />
                      </Button>
                      <Button
                        className="primary"
                        aria-label="Duyệt"
                        disabled={approveReq.isPending || declineReq.isPending}
                        onClick={() => approveReq.mutate(req.id)}
                      >
                        <Check size={15} />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="pocket-group">
            <div className="heading">
              <h2 className="hub-label">Thành viên ({members.length}/20)</h2>
              <Button className="primary" onClick={() => setInviting(true)}>
                <UserPlus size={16} /> Mời bạn bè
              </Button>
            </div>
            <div className="pocket-list hub-list">
              {members.map((m) => (
                <div key={m.id} className="pocket-row">
                  <Avatar name={m.fullName} url={m.avatarUrl} size={38} />
                  <span className="pocket-copy">
                    <strong className="member-name-row">
                      {m.fullName}
                      {m.role === "owner" && (
                        <span className="owner-badge">
                          <Crown size={11} aria-hidden="true" /> Trưởng nhóm
                        </span>
                      )}
                    </strong>
                    <small>
                      {m.handle ? `@${m.handle}` : m.role === "owner" ? "Quản lý nhóm" : "Thành viên"}
                      {m.role !== "owner" && m.hasExpenses ? " · Đã có chi tiêu" : ""}
                    </small>
                  </span>
                  {isOwner && m.role !== "owner" && (
                    <button
                      type="button"
                      className="member-remove-btn"
                      disabled={Boolean(m.hasExpenses)}
                      title={
                        m.hasExpenses
                          ? "Thành viên đã có chi tiêu hoặc phần chia nên chưa thể xóa"
                          : `Xóa ${m.fullName} khỏi nhóm`
                      }
                      aria-label={`Xóa ${m.fullName}`}
                      onClick={() => setRemovingMember(m)}
                    >
                      <UserMinus size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {isOwner && members.some((m) => m.role !== "owner" && m.hasExpenses) && (
              <small className="member-rule-note">
                Thành viên đã có khoản chi hoặc phần chia không thể xóa để tránh sai lệch sổ sách và quyết toán.
              </small>
            )}
          </section>

          {isOwner && (
            <Card className="grid gap-2">
              {data.unsettledMonths.length > 0 ? (
                <p className="notice warning" role="status">
                  Chưa thể xóa nhóm vì còn tháng chưa quyết toán:{" "}
                  <strong>
                    {data.unsettledMonths
                      .map((mk) => `${mk.slice(5)}/${mk.slice(0, 4)}`)
                      .join(", ")}
                  </strong>
                  . Tất cả thành viên cần xác nhận quyết toán hết các tháng trước
                  khi xóa.
                </p>
              ) : (
                <small className="muted">
                  Tất cả các tháng có chi tiêu đã được quyết toán. Chủ nhóm có thể
                  xóa nhóm nếu không còn dùng nữa.
                </small>
              )}
              <Button
                type="button"
                className="danger"
                disabled={data.unsettledMonths.length > 0}
                onClick={() => setDeletingGroup(true)}
              >
                <Trash2 size={15} aria-hidden="true" />
                Xóa nhóm
              </Button>
            </Card>
          )}
        </div>
      )}

      {editing && (
        <GroupExpenseDialog
          groupId={id}
          members={members}
          expense={editing === "new" ? undefined : editing}
          defaultDate={month === todayStr.slice(0, 7) ? todayStr : `${month}-01`}
          close={() => setEditing(null)}
          saved={() => {
            setEditing(null);
            refreshAll();
          }}
        />
      )}

      {inviting && (
        <InviteDialog
          groupId={id}
          isOwner={isOwner}
          activeLink={data.activeLink}
          close={() => setInviting(false)}
          changed={refreshAll}
        />
      )}

      {reopening && (
        <ReopenMonthDialog
          groupId={id}
          month={month}
          close={() => setReopening(false)}
          reopened={() => {
            setReopening(false);
            refreshAll();
          }}
        />
      )}

      {deletingGroup && (
        <DeleteGroupDialog
          groupId={id}
          groupName={group.name}
          close={() => setDeletingGroup(false)}
          deleted={() => {
            void client.invalidateQueries({ queryKey: ["groups"] });
            notify("Đã xóa nhóm.");
            navigate("/groups", { replace: true });
          }}
        />
      )}

      {removingMember && (
        <RemoveMemberDialog
          groupId={id}
          member={removingMember}
          close={() => setRemovingMember(null)}
          removed={() => {
            setRemovingMember(null);
            refreshAll();
          }}
        />
      )}
    </div>
  );
}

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
  const [expenseDate, setExpenseDate] = useState(expense?.expenseDate ?? defaultDate);
  const [period, setPeriod] = useState<GroupPeriod>(expense?.period ?? "evening");
  const [content, setContent] = useState(expense?.content ?? "");
  const [amount, setAmount] = useState(expense ? String(expense.amount) : "");
  const [notes, setNotes] = useState(expense?.notes ?? "");
  const [splitIds, setSplitIds] = useState<string[]>(
    expense ? expense.splits.map((s) => s.userId) : members.map((m) => m.id),
  );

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
      if (!splitIds.length) throw new Error("Chọn ít nhất 1 người cùng chịu khoản chi.");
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
      notify(expense ? "Đã cập nhật khoản chi nhóm." : "Đã thêm khoản chi nhóm.");
      saved();
    },
  });

  const remove = useMutation({
    mutationFn: () => apiClient.delete(`/groups/${groupId}/expenses/${expense!.id}`),
    onSuccess: () => {
      notify("Đã xóa khoản chi nhóm.");
      saved();
    },
  });

  const busy = save.isPending || remove.isPending;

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
          <CurrencyInput label="Số tiền (đ)" value={amount} onChange={setAmount} />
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
                      <Check size={14} className="split-chip-check" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
            {perPerson > 0 && (
              <small className="split-preview">
                Chia đều {splitIds.length} người → mỗi người chịu ~{money(perPerson)}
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
              onClick={() => {
                if (confirm("Xóa khoản chi này? Nhật ký sẽ lưu lại thao tác xóa."))
                  remove.mutate();
              }}
            >
              <Trash2 size={15} /> Xóa khoản chi
            </Button>
          )}
        </fieldset>
      </form>
    </AdaptiveDialog>
  );
}

function InviteDialog({
  groupId,
  isOwner,
  activeLink,
  close,
  changed,
}: {
  groupId: string;
  isOwner: boolean;
  activeLink: { id: string; expiresAt: string } | null;
  close: () => void;
  changed: () => void;
}) {
  const [tab, setTab] = useState<"link" | "search" | "email">(isOwner ? "link" : "search");
  const [createdUrl, setCreatedUrl] = useState("");
  const [q, setQ] = useState("");
  const [email, setEmail] = useState("");
  const [emailMsg, setEmailMsg] = useState("");

  const createLink = useMutation({
    mutationFn: () =>
      apiClient.post<{ token: string; path: string }>(`/groups/${groupId}/invites/link`, {}),
    onSuccess: (res) => {
      const full = `${window.location.origin}${res.path}`;
      setCreatedUrl(full);
      changed();
      notify("Đã tạo link mời (hạn 7 ngày).");
    },
  });

  const revokeLink = useMutation({
    mutationFn: () => apiClient.delete(`/groups/${groupId}/invites/link`),
    onSuccess: () => {
      setCreatedUrl("");
      changed();
      notify("Đã thu hồi link mời.");
    },
  });

  const search = useQuery({
    queryKey: ["group-user-search", q],
    queryFn: () =>
      apiClient.get<SearchUserResult[]>(
        `/groups/users/search?q=${encodeURIComponent(q.trim())}`,
      ),
    enabled: tab === "search" && q.trim().length >= 2,
  });

  const inviteUser = useMutation({
    mutationFn: (targetUserId: string) =>
      apiClient.post(`/groups/${groupId}/invites/user`, { targetUserId }),
    onSuccess: () => {
      changed();
      notify("Đã gửi lời mời tham gia nhóm.");
    },
  });

  const inviteEmail = useMutation({
    mutationFn: () =>
      apiClient.post<{ message: string }>(`/groups/${groupId}/invites/email`, {
        email: email.trim(),
      }),
    onSuccess: (res) => {
      setEmail("");
      setEmailMsg(res.message);
      changed();
    },
  });

  return (
    <AdaptiveDialog title="Mời bạn bè" onClose={close}>
      <div className="group-tabs">
        {isOwner && (
          <button type="button" aria-selected={tab === "link"} onClick={() => setTab("link")}>
            <Link2 size={14} /> Link
          </button>
        )}
        <button type="button" aria-selected={tab === "search"} onClick={() => setTab("search")}>
          <Search size={14} /> Tên/@handle
        </button>
        <button type="button" aria-selected={tab === "email"} onClick={() => setTab("email")}>
          <Mail size={14} /> Email
        </button>
      </div>

      {tab === "link" && isOwner && (
        <div className="grid gap-3">
          <small className="muted">
            Link có hiệu lực 7 ngày. Bạn bè bấm link → Xin tham gia → bạn duyệt mới vào nhóm.
          </small>
          {createdUrl && (
            <div className="invite-link-box">
              <code>{createdUrl}</code>
              <Button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(createdUrl);
                  notify("Đã sao chép link mời.");
                }}
              >
                <Copy size={15} /> Chép
              </Button>
            </div>
          )}
          <ErrorText error={createLink.error || revokeLink.error} />
          <Button
            className="primary"
            disabled={createLink.isPending}
            onClick={() => createLink.mutate()}
          >
            {activeLink || createdUrl ? "Tạo link mới (thay link cũ)" : "Tạo link mời"}
          </Button>
          {(activeLink || createdUrl) && (
            <Button
              type="button"
              className="danger"
              disabled={revokeLink.isPending}
              onClick={() => revokeLink.mutate()}
            >
              Thu hồi link hiện tại
            </Button>
          )}
        </div>
      )}

      {tab === "search" && (
        <div className="grid gap-3">
          <label>
            Tìm theo tên hiển thị hoặc @handle
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Ví dụ: Ca Nam hoặc ca-nam"
            />
          </label>
          <small className="muted">Không hỗ trợ tìm bằng email để bảo vệ thông tin.</small>
          <ErrorText error={search.error || inviteUser.error} />
          <div className="grid gap-2">
            {search.data?.map((u) => (
              <div key={u.id} className="search-user-row">
                <Avatar name={u.fullName} url={u.avatarUrl} size={34} />
                <div className="pocket-copy">
                  <strong>{u.fullName}</strong>
                  <small>{u.handle ? `@${u.handle}` : "Thành viên"}</small>
                </div>
                <Button
                  type="button"
                  disabled={inviteUser.isPending}
                  onClick={() => inviteUser.mutate(u.id)}
                >
                  Mời
                </Button>
              </div>
            ))}
            {q.trim().length >= 2 && search.data && !search.data.length && (
              <small className="muted">Không tìm thấy người dùng phù hợp.</small>
            )}
          </div>
        </div>
      )}

      {tab === "email" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setEmailMsg("");
            inviteEmail.mutate();
          }}
        >
          <label>
            Email người nhận
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ban@example.com"
              required
            />
          </label>
          <small className="muted">
            Hệ thống sẽ gửi thông báo trực tiếp qua email mà không hiển thị thông tin tài khoản.
          </small>
          {emailMsg && (
            <p className="notice safe" role="status">
              {emailMsg}
            </p>
          )}
          <ErrorText error={inviteEmail.error} />
          <Button type="submit" className="primary" disabled={inviteEmail.isPending}>
            {inviteEmail.isPending ? "Đang gửi…" : "Gửi lời mời"}
          </Button>
        </form>
      )}
    </AdaptiveDialog>
  );
}

function DeleteGroupDialog({
  groupId,
  groupName,
  close,
  deleted,
}: {
  groupId: string;
  groupName: string;
  close: () => void;
  deleted: () => void;
}) {
  const [confirmName, setConfirmName] = useState("");
  const remove = useMutation({
    mutationFn: () => apiClient.delete(`/groups/${groupId}`),
    onSuccess: deleted,
  });
  const matched = confirmName.trim() === groupName.trim();
  return (
    <AdaptiveDialog
      title="Xóa nhóm chi tiêu"
      onClose={() => {
        if (!remove.isPending) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!matched || remove.isPending) return;
          remove.mutate();
        }}
      >
        <p>
          Toàn bộ khoản chi, phần chia, quyết toán và lịch sử của nhóm{" "}
          <strong>“{groupName}”</strong> sẽ bị xóa vĩnh viễn và không thể khôi phục.
        </p>
        <label>
          Nhập chính xác tên nhóm để xác nhận
          <input
            value={confirmName}
            onChange={(e) => setConfirmName(e.target.value)}
            placeholder={groupName}
            autoFocus
          />
        </label>
        <ErrorText error={remove.error} />
        <div className="chips">
          <Button type="button" disabled={remove.isPending} onClick={close}>
            Hủy
          </Button>
          <Button
            type="submit"
            className="danger"
            disabled={!matched || remove.isPending}
          >
            {remove.isPending ? "Đang xóa…" : "Xóa vĩnh viễn"}
          </Button>
        </div>
      </form>
    </AdaptiveDialog>
  );
}

function ReopenMonthDialog({
  groupId,
  month,
  close,
  reopened,
}: {
  groupId: string;
  month: string;
  close: () => void;
  reopened: () => void;
}) {
  const [reason, setReason] = useState("");
  const submit = useMutation({
    mutationFn: () =>
      apiClient.post(`/groups/${groupId}/settlements/reopen`, {
        monthKey: month,
        reason: reason.trim(),
      }),
    onSuccess: () => {
      notify("Đã mở lại tháng và hủy các xác nhận cũ.");
      reopened();
    },
  });
  return (
    <AdaptiveDialog
      title="Mở lại tháng đã quyết toán"
      onClose={() => {
        if (!submit.isPending) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit.mutate();
        }}
      >
        <label>
          Lý do mở lại (3–500 ký tự)
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            minLength={3}
            maxLength={500}
            rows={3}
            required
          />
        </label>
        <ErrorText error={submit.error} />
        <Button type="submit" className="primary" disabled={submit.isPending}>
          {submit.isPending ? "Đang xử lý…" : "Xác nhận mở lại"}
        </Button>
      </form>
    </AdaptiveDialog>
  );
}

function RemoveMemberDialog({
  groupId,
  member,
  close,
  removed,
}: {
  groupId: string;
  member: GroupDetail["members"][number];
  close: () => void;
  removed: () => void;
}) {
  const remove = useMutation({
    mutationFn: () =>
      apiClient.delete(`/groups/${groupId}/members/${member.id}`),
    onSuccess: () => {
      notify(`Đã xóa ${member.fullName} khỏi nhóm.`);
      removed();
    },
  });
  return (
    <AdaptiveDialog
      title="Xóa thành viên"
      onClose={() => {
        if (!remove.isPending) close();
      }}
    >
      <div className="grid gap-3">
        <p>
          Bạn có chắc muốn xóa <strong>{member.fullName}</strong> khỏi nhóm?
          Thành viên này chưa có khoản chi hoặc phần chia nào nên việc xóa không
          ảnh hưởng tới sổ sách hay quyết toán.
        </p>
        <ErrorText error={remove.error} />
        <div className="chips">
          <Button type="button" disabled={remove.isPending} onClick={close}>
            Hủy
          </Button>
          <Button
            type="button"
            className="danger"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {remove.isPending ? "Đang xóa…" : "Xóa thành viên"}
          </Button>
        </div>
      </div>
    </AdaptiveDialog>
  );
}
