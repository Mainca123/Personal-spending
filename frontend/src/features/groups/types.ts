import { create } from "zustand";

export const useGroupTitle = create<{ title: string }>(() => ({ title: "" }));

export type GroupPeriod = "morning" | "noon" | "afternoon" | "evening";

export const GROUP_PERIODS: Array<{ value: GroupPeriod; label: string }> = [
  { value: "morning", label: "Sáng" },
  { value: "noon", label: "Trưa" },
  { value: "afternoon", label: "Chiều" },
  { value: "evening", label: "Tối" },
];

export interface GroupMemberPreview {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  role: "owner" | "member";
}

export interface GroupSummary {
  id: string;
  name: string;
  description: string;
  role: "owner" | "member";
  memberCount: number;
  members: GroupMemberPreview[];
  totalSpent: number;
  myPaid: number;
  myOwed: number;
  myBalance: number;
}

export interface PendingInvite {
  id: string;
  groupId: string;
  groupName: string;
  inviterName: string;
  inviterAvatar: string | null;
  type: string;
  expiresAt: string;
}

export interface GroupsOverview {
  month: string;
  ownedCount: number;
  maxGroups: number;
  groups: GroupSummary[];
  pendingInvites: PendingInvite[];
}

export interface GroupMemberStat {
  id: string;
  fullName: string;
  handle: string | null;
  avatarUrl: string | null;
  role: "owner" | "member";
  hasExpenses?: boolean;
  paid: number;
  owed: number;
  balance: number;
  status: "Được nhận" | "Cần trả" | "Cân bằng";
}

export interface GroupExpense {
  id: string;
  expenseDate: string;
  period: GroupPeriod;
  periodLabel: string;
  paidBy: string;
  payerName: string;
  payerAvatar: string | null;
  content: string;
  amount: number;
  splitLabel: string;
  notes: string;
  splits: Array<{ userId: string; shareAmount: number }>;
  canEdit: boolean;
}

export interface GroupDetail {
  group: {
    id: string;
    name: string;
    description: string;
    myRole: "owner" | "member";
  };
  month: string;
  months: string[];
  summary: {
    totalSpent: number;
    expenseCount: number;
    myPaid: number;
    myOwed: number;
    myBalance: number;
  };
  settlement: {
    month: string;
    past: boolean;
    isCurrentMonth?: boolean;
    closed: boolean;
    fingerprint: string;
    revision: number;
    confirmations: Array<{ userId: string; fullName: string; at: string }>;
    totalMembers: number;
    myConfirmed: boolean;
    closedAt: string | null;
  };
  members: GroupMemberStat[];
  expenses: GroupExpense[];
  pendingApprovals: Array<{
    id: string;
    userId: string;
    fullName: string;
    handle: string | null;
    avatarUrl: string | null;
    createdAt: string;
  }>;
  activeLink: { id: string; expiresAt: string } | null;
  unsettledMonths: string[];
  auditLogs: Array<{
    id: string;
    action: string;
    actorName: string;
    targetId: string;
    note: string;
    createdAt: string;
  }>;
}

export interface SearchUserResult {
  id: string;
  fullName: string;
  handle: string | null;
  avatarUrl: string | null;
}

export function balanceText(balance: number) {
  if (balance > 0) return { label: "Được nhận", cls: "balance-pos" };
  if (balance < 0) return { label: "Cần trả", cls: "balance-neg" };
  return { label: "Cân bằng", cls: "balance-zero" };
}
