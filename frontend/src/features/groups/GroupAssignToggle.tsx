import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, RefreshCw, Users } from "lucide-react";
import { Avatar } from "../../components/Avatar";
import { apiClient, useAuth } from "../../lib/api";
import {
  GROUP_PERIODS,
  type GroupMemberPreview,
  type GroupPeriod,
  type GroupsOverview,
} from "./types";
import "./groups.css";

export interface GroupAssignValue {
  enabled: boolean;
  groupId: string;
  groupName: string;
  period: GroupPeriod;
  splitMemberIds: string[];
}

export interface GroupMembersResponse {
  group: { id: string; name: string };
  month: string | null;
  closed: boolean;
  members: Array<GroupMemberPreview & { handle: string | null }>;
}

export function defaultGroupPeriod(timeStr?: string): GroupPeriod {
  const hour = Number((timeStr ?? "").split(":")[0] || new Date().getHours());
  if (hour < 11) return "morning";
  if (hour < 14) return "noon";
  if (hour < 18) return "afternoon";
  return "evening";
}

export const qrGroupTargetKey = (txId: string) => "qrGroupTarget:" + txId;

export interface QrGroupTarget {
  groupId: string;
  groupName: string;
  period: GroupPeriod;
  splitMemberIds: string[];
  content: string;
}

export function saveQrGroupTarget(txId: string, target: QrGroupTarget) {
  localStorage.setItem(qrGroupTargetKey(txId), JSON.stringify(target));
}

export function readQrGroupTarget(txId: string): QrGroupTarget | null {
  try {
    const raw = localStorage.getItem(qrGroupTargetKey(txId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as QrGroupTarget;
    if (!parsed?.groupId || !Array.isArray(parsed.splitMemberIds)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearQrGroupTarget(txId: string) {
  localStorage.removeItem(qrGroupTargetKey(txId));
}

/**
 * Unobtrusive optional toggle for pushing a new expense / scanned receipt / QR
 * payment directly to a spending group. Renders NOTHING for personal-only users
 * (0 groups) so their flow stays 100% untouched.
 */
export function GroupAssignToggle({
  month,
  value,
  onChange,
  onReadyChange,
  disabled = false,
}: {
  month: string;
  value: GroupAssignValue;
  onChange: (next: GroupAssignValue) => void;
  onReadyChange?: (ready: boolean) => void;
  disabled?: boolean;
}) {
  const userId = useAuth((s) => s.session?.user.id);
  const groupsQuery = useQuery({
    queryKey: ["groups", userId],
    queryFn: () => apiClient.get<GroupsOverview>("/groups"),
    enabled: Boolean(userId),
    staleTime: 60_000,
  });

  const groups = groupsQuery.data?.groups ?? [];
  const activeGroupId =
    value.groupId || (groups.length === 1 ? groups[0].id : "");
  const activeGroup = groups.find((g) => g.id === activeGroupId);

  const membersQuery = useQuery({
    queryKey: ["group-members", activeGroupId, month, userId],
    queryFn: () =>
      apiClient.get<GroupMembersResponse>(
        `/groups/${activeGroupId}/members?month=${month}`,
      ),
    enabled: Boolean(userId && value.enabled && activeGroupId),
  });

  const members = membersQuery.data?.members ?? [];
  const isClosed = Boolean(membersQuery.data?.closed);
  const ready =
    !value.enabled ||
    Boolean(
      activeGroupId &&
        membersQuery.data &&
        !membersQuery.isError &&
        !isClosed &&
        value.splitMemberIds.length > 0,
    );

  useEffect(() => {
    onReadyChange?.(ready);
  }, [ready, onReadyChange]);

  useEffect(() => {
    if (!value.enabled) return;
    if (activeGroupId && activeGroupId !== value.groupId) {
      onChange({
        ...value,
        groupId: activeGroupId,
        groupName: activeGroup?.name ?? "",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.enabled, activeGroupId, activeGroup?.name]);

  useEffect(() => {
    if (!value.enabled || !membersQuery.data) return;
    const validIds = membersQuery.data.members.map((m) => m.id);
    const sameGroupValid = value.splitMemberIds.filter((id) =>
      validIds.includes(id),
    );
    if (
      sameGroupValid.length === 0 &&
      value.splitMemberIds.length === 0 &&
      validIds.length > 0
    ) {
      onChange({
        ...value,
        groupId: membersQuery.data.group.id,
        groupName: membersQuery.data.group.name,
        splitMemberIds: validIds,
      });
    } else if (sameGroupValid.length !== value.splitMemberIds.length) {
      onChange({
        ...value,
        groupId: membersQuery.data.group.id,
        groupName: membersQuery.data.group.name,
        splitMemberIds: sameGroupValid,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.enabled, membersQuery.data?.group.id, membersQuery.data?.members]);

  // Personal-only users see ZERO extra UI.
  if (!groups.length) return null;

  return (
    <div className={"group-assign-box" + (value.enabled ? " open" : "")}>
      <label className="group-assign-switch">
        <input
          type="checkbox"
          checked={value.enabled}
          disabled={disabled}
          onChange={(e) => {
            const nextEnabled = e.currentTarget.checked;
            const auto = groups.length === 1 ? groups[0] : undefined;
            onChange({
              ...value,
              enabled: nextEnabled,
              groupId: value.groupId || auto?.id || "",
              groupName: value.groupName || auto?.name || "",
            });
          }}
        />
        <Users size={16} aria-hidden="true" />
        <span>
          <strong>Chi cho nhóm?</strong>
          <small>
            {value.enabled
              ? "Đẩy thẳng vào nhóm, không cần tách sau"
              : "Bật nếu khoản này chi chung cho nhóm"}
          </small>
        </span>
      </label>

      {value.enabled && (
        <div className="group-assign-body">
          {groups.length > 1 && (
            <label>
              Chọn nhóm
              <select
                value={activeGroupId}
                disabled={disabled}
                onChange={(e) => {
                  const g = groups.find((x) => x.id === e.target.value);
                  onChange({
                    ...value,
                    groupId: e.target.value,
                    groupName: g?.name ?? "",
                    splitMemberIds: [],
                  });
                }}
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
          {groups.length === 1 && (
            <div className="move-group-pill">
              Nhóm nhận: <strong>{groups[0].name}</strong>
            </div>
          )}

          <div className="field-group">
            <span className="field-label">Buổi</span>
            <div className="period-chips">
              {GROUP_PERIODS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  disabled={disabled}
                  aria-pressed={value.period === p.value}
                  onClick={() => onChange({ ...value, period: p.value })}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {activeGroupId && membersQuery.isLoading && (
            <small className="muted">Đang tải thành viên nhóm…</small>
          )}
          {activeGroupId && membersQuery.isError && (
            <div className="notice warning">
              <span>Không tải được danh sách thành viên.</span>
              <button
                type="button"
                className="pocket-link"
                onClick={() => void membersQuery.refetch()}
              >
                <RefreshCw size={13} aria-hidden="true" /> Thử lại
              </button>
            </div>
          )}
          {isClosed && (
            <small className="move-error">
              Tháng {month.slice(5)}/{month.slice(0, 4)} của nhóm này đã quyết
              toán và khóa.
            </small>
          )}

          {members.length > 0 && (
            <div className="field-group">
              <div className="heading">
                <span className="field-label">Chia cho ai?</span>
                <button
                  type="button"
                  className="pocket-link"
                  disabled={disabled}
                  onClick={() =>
                    onChange({
                      ...value,
                      splitMemberIds: members.map((m) => m.id),
                    })
                  }
                >
                  Tất cả
                </button>
              </div>
              <div className="split-member-grid">
                {members.map((m) => {
                  const selected = value.splitMemberIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={disabled}
                      className={"split-chip" + (selected ? " active" : "")}
                      aria-pressed={selected}
                      onClick={() =>
                        onChange({
                          ...value,
                          splitMemberIds: selected
                            ? value.splitMemberIds.filter((id) => id !== m.id)
                            : [...value.splitMemberIds, m.id],
                        })
                      }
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
            </div>
          )}
        </div>
      )}
    </div>
  );
}
