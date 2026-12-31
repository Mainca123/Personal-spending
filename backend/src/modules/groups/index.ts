import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { PoolClient } from "pg";
import { z } from "zod";
import { pool } from "../../config/db.js";
import { env } from "../../config/env.js";
import { invalidate } from "../../config/cache.js";
import { requireOpenPeriod } from "../../utils/periods.js";
import { ApiError, ok, uid, idOf, label, month, day, today, containsLiteral } from "../../utils/api.js";
import { deliver, mailAvailable } from "../reminders/index.js";
import { splitAmountEvenly } from "./utils.js";

const MAX_GROUPS_PER_OWNER = 5;
const MAX_MEMBERS_PER_GROUP = 20;
const PERIODS = ["morning", "noon", "afternoon", "evening"] as const;
type Period = (typeof PERIODS)[number];
const PERIOD_LABEL: Record<Period, string> = {
  morning: "Sáng",
  noon: "Trưa",
  afternoon: "Chiều",
  evening: "Tối",
};
const PERIOD_ORDER: Record<Period, number> = {
  morning: 1,
  noon: 2,
  afternoon: 3,
  evening: 4,
};

const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

async function withTx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const res = await fn(c);
    await c.query("COMMIT");
    return res;
  } catch (err) {
    await c.query("ROLLBACK");
    throw err;
  } finally {
    c.release();
  }
}

async function requireMember(c: PoolClient, groupId: string, userId: string) {
  const { rows } = await c.query<{ role: "owner" | "member" }>(
    "SELECT role FROM group_members WHERE group_id = $1 AND user_id = $2",
    [groupId, userId],
  );
  if (!rows.length) {
    throw new ApiError(403, "FORBIDDEN", "Bạn không phải thành viên của nhóm này.");
  }
  return rows[0].role;
}

async function requireOwner(c: PoolClient, groupId: string, userId: string) {
  const role = await requireMember(c, groupId, userId);
  if (role !== "owner") {
    throw new ApiError(403, "FORBIDDEN", "Chỉ chủ nhóm mới có quyền thực hiện thao tác này.");
  }
}

async function lockGroup(c: PoolClient, groupId: string) {
  const { rows } = await c.query<{ id: string }>(
    "SELECT id FROM groups WHERE id = $1 FOR UPDATE",
    [groupId],
  );
  if (!rows.length) {
    throw new ApiError(404, "NOT_FOUND", "Không tìm thấy nhóm.");
  }
}

async function resetPendingSettlements(c: PoolClient, groupId: string, userId: string) {
  await c.query(
    `UPDATE group_month_settlements
     SET status = 'OPEN', revision = revision + 1, fingerprint = '', confirmations = '{}'::jsonb,
         updated_by = $2, updated_at = now()
     WHERE group_id = $1 AND status = 'PENDING'`,
    [groupId, userId],
  );
}

async function writeAudit(
  c: PoolClient,
  groupId: string,
  actorUserId: string,
  action: string,
  targetId: string,
  beforeSnapshot: unknown,
  afterSnapshot: unknown,
  note = "",
) {
  await c.query(
    `INSERT INTO group_audit_logs (group_id, actor_user_id, action, target_id, before_snapshot, after_snapshot, note)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      groupId,
      actorUserId,
      action,
      targetId,
      beforeSnapshot ? JSON.stringify(beforeSnapshot) : null,
      afterSnapshot ? JSON.stringify(afterSnapshot) : null,
      note.slice(0, 500),
    ],
  );
}

interface MonthExpenseRow {
  id: string;
  expense_date: string;
  period: Period;
  paid_by: string;
  content: string;
  amount: string;
  split_label: string;
  notes: string;
  created_at: Date;
  splits: Array<{ userId: string; shareAmount: number }>;
}

function monthDateRange(monthKey: string): { start: string; end: string } {
  const [y, m] = monthKey.split("-").map(Number);
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  return {
    start: `${monthKey}-01`,
    end: `${nextY}-${String(nextM).padStart(2, "0")}-01`,
  };
}

async function insertSplitsBatch(
  c: PoolClient,
  expenseId: string,
  memberIds: string[],
  shares: Record<string, number>,
) {
  if (!memberIds.length) return;
  const amounts = memberIds.map((id) => shares[id]);
  await c.query(
    `INSERT INTO group_expense_splits (expense_id, user_id, share_amount)
     SELECT $1, u, a FROM unnest($2::uuid[], $3::bigint[]) AS t(u, a)`,
    [expenseId, memberIds, amounts],
  );
}

async function loadMonthExpenses(c: PoolClient, groupId: string, monthKey: string) {
  const { start, end } = monthDateRange(monthKey);
  const { rows } = await c.query<{
    id: string;
    expense_date: string;
    period: Period;
    paid_by: string;
    content: string;
    amount: string;
    split_label: string;
    notes: string;
    created_at: Date;
  }>(
    `SELECT id, to_char(expense_date, 'YYYY-MM-DD') AS expense_date, period, paid_by, content, amount::text, split_label, notes, created_at
     FROM group_expenses
     WHERE group_id = $1 AND expense_date >= $2::date AND expense_date < $3::date
     ORDER BY expense_date DESC, created_at DESC`,
    [groupId, start, end],
  );
  if (!rows.length) return [] as MonthExpenseRow[];
  const ids = rows.map((r) => r.id);
  const { rows: splitRows } = await c.query<{
    expense_id: string;
    user_id: string;
    share_amount: string;
  }>(
    "SELECT expense_id, user_id, share_amount::text FROM group_expense_splits WHERE expense_id = ANY($1::uuid[])",
    [ids],
  );
  const byExp = new Map<string, Array<{ userId: string; shareAmount: number }>>();
  for (const s of splitRows) {
    const arr = byExp.get(s.expense_id) ?? [];
    arr.push({ userId: s.user_id, shareAmount: Number(s.share_amount) });
    byExp.set(s.expense_id, arr);
  }
  return rows.map((r) => ({ ...r, splits: byExp.get(r.id) ?? [] }));
}

function fingerprintMonth(revision: number, expenses: MonthExpenseRow[]) {
  const canonical = expenses
    .map((x) => [
      x.id,
      x.expense_date,
      x.period,
      x.paid_by,
      x.content,
      Number(x.amount),
      x.split_label,
      x.notes,
      [...x.splits].sort((a, b) => a.userId.localeCompare(b.userId)).map((s) => [s.userId, s.shareAmount]),
    ])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return sha256(JSON.stringify([revision, canonical]));
}

async function prepareMonthMutation(c: PoolClient, groupId: string, monthKeys: string[], userId: string) {
  const unique = [...new Set(monthKeys)].sort();
  for (const mk of unique) {
    const { rows } = await c.query<{ status: string; revision: number }>(
      `INSERT INTO group_month_settlements (group_id, month_key, status, revision, confirmations, updated_by, updated_at)
       VALUES ($1, $2, 'OPEN', 0, '{}'::jsonb, $3, now())
       ON CONFLICT (group_id, month_key) DO UPDATE SET updated_at = group_month_settlements.updated_at
       RETURNING status, revision`,
      [groupId, mk, userId],
    );
    if (rows[0]?.status === "CLOSED") {
      throw new ApiError(
        409,
        "MONTH_CLOSED",
        `Tháng ${mk.slice(5)}/${mk.slice(0, 4)} đã quyết toán. Chủ nhóm cần mở lại trước khi sửa.`,
      );
    }
    await c.query(
      `UPDATE group_month_settlements
       SET revision = revision + 1, status = 'OPEN', confirmations = '{}'::jsonb, fingerprint = '', updated_by = $3, updated_at = now()
       WHERE group_id = $1 AND month_key = $2`,
      [groupId, mk, userId],
    );
  }
}

async function getUserBasics(c: PoolClient | typeof pool, userId: string) {
  const { rows } = await c.query<{ id: string; email: string; full_name: string }>(
    "SELECT id, email, full_name FROM users WHERE id = $1",
    [userId],
  );
  if (!rows[0]) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy người dùng.");
  return { id: rows[0].id, email: rows[0].email, fullName: rows[0].full_name };
}

export function groupRoutes(app: FastifyInstance) {
  // List user's groups + pending direct/email invites
  app.get("/groups", async (req) => {
    const userId = uid(req);
    const me = await getUserBasics(pool, userId);
    const currentMonth = today().slice(0, 7);
    const { rows: myGroups } = await pool.query<{
      id: string;
      name: string;
      description: string;
      created_by: string;
      role: "owner" | "member";
      created_at: Date;
    }>(
      `SELECT g.id, g.name, g.description, g.created_by, gm.role, g.created_at
       FROM groups g
       JOIN group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = $1
       ORDER BY g.created_at DESC`,
      [userId],
    );
    const groupIds = myGroups.map((g) => g.id);
    const membersByGroup = new Map<
      string,
      Array<{ id: string; fullName: string; avatarUrl: string | null; role: string }>
    >();
    const balanceByGroup = new Map<string, { paid: number; owed: number; totalSpent: number }>();
    if (groupIds.length) {
      const { rows: memberRows } = await pool.query<{
        group_id: string;
        id: string;
        full_name: string;
        avatar_url: string | null;
        role: string;
      }>(
        `SELECT gm.group_id, u.id, u.full_name, u.avatar_url, gm.role
         FROM group_members gm
         JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = ANY($1::uuid[])
         ORDER BY gm.joined_at ASC`,
        [groupIds],
      );
      for (const m of memberRows) {
        const list = membersByGroup.get(m.group_id) ?? [];
        list.push({ id: m.id, fullName: m.full_name, avatarUrl: m.avatar_url, role: m.role });
        membersByGroup.set(m.group_id, list);
      }
      const { start, end } = monthDateRange(currentMonth);
      const { rows: spentRows } = await pool.query<{
        group_id: string;
        total_spent: string;
        my_paid: string;
      }>(
        `SELECT group_id,
                coalesce(sum(amount), 0)::text AS total_spent,
                coalesce(sum(amount) FILTER (WHERE paid_by = $2), 0)::text AS my_paid
         FROM group_expenses
         WHERE group_id = ANY($1::uuid[]) AND expense_date >= $3::date AND expense_date < $4::date
         GROUP BY group_id`,
        [groupIds, userId, start, end],
      );
      const { rows: owedRows } = await pool.query<{ group_id: string; my_owed: string }>(
        `SELECT e.group_id, coalesce(sum(s.share_amount), 0)::text AS my_owed
         FROM group_expenses e
         JOIN group_expense_splits s ON s.expense_id = e.id
         WHERE e.group_id = ANY($1::uuid[]) AND s.user_id = $2
           AND e.expense_date >= $3::date AND e.expense_date < $4::date
         GROUP BY e.group_id`,
        [groupIds, userId, start, end],
      );
      for (const g of groupIds) balanceByGroup.set(g, { paid: 0, owed: 0, totalSpent: 0 });
      for (const r of spentRows) {
        const b = balanceByGroup.get(r.group_id)!;
        b.totalSpent = Number(r.total_spent);
        b.paid = Number(r.my_paid);
      }
      for (const r of owedRows) {
        balanceByGroup.get(r.group_id)!.owed = Number(r.my_owed);
      }
    }

    const { rows: invites } = await pool.query<{
      id: string;
      group_id: string;
      group_name: string;
      inviter_name: string;
      inviter_avatar: string | null;
      type: string;
      expires_at: Date;
    }>(
      `SELECT i.id, i.group_id, g.name AS group_name, u.full_name AS inviter_name, u.avatar_url AS inviter_avatar, i.type, i.expires_at
       FROM group_invites i
       JOIN groups g ON g.id = i.group_id
       JOIN users u ON u.id = i.invited_by
       WHERE i.status = 'pending' AND i.expires_at > now()
         AND (i.target_user_id = $1 OR lower(i.target_email) = lower($2))
         AND NOT EXISTS (
           SELECT 1 FROM group_members gm WHERE gm.group_id = i.group_id AND gm.user_id = $1
         )
       ORDER BY i.created_at DESC`,
      [userId, me.email],
    );

    const ownedCount = myGroups.filter((g) => g.role === "owner").length;
    return ok({
      month: currentMonth,
      ownedCount,
      maxGroups: MAX_GROUPS_PER_OWNER,
      groups: myGroups.map((g) => {
        const members = membersByGroup.get(g.id) ?? [];
        const bal = balanceByGroup.get(g.id) ?? { paid: 0, owed: 0, totalSpent: 0 };
        return {
          id: g.id,
          name: g.name,
          description: g.description,
          role: g.role,
          memberCount: members.length,
          members: members.slice(0, 5),
          totalSpent: bal.totalSpent,
          myPaid: bal.paid,
          myOwed: bal.owed,
          myBalance: bal.paid - bal.owed,
        };
      }),
      pendingInvites: invites.map((i) => ({
        id: i.id,
        groupId: i.group_id,
        groupName: i.group_name,
        inviterName: i.inviter_name,
        inviterAvatar: i.inviter_avatar,
        type: i.type,
        expiresAt: i.expires_at,
      })),
    });
  });

  // Create group (max 5 per user)
  app.post("/groups", async (req) => {
    const userId = uid(req);
    const body = z
      .strictObject({
        name: label(120),
        description: z.string().trim().max(300).optional().default(""),
      })
      .parse(req.body);
    return withTx(async (c) => {
      await c.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [userId]);
      const { rows: cnt } = await c.query<{ c: string }>(
        "SELECT count(*)::text AS c FROM groups WHERE created_by = $1",
        [userId],
      );
      if (Number(cnt[0].c) >= MAX_GROUPS_PER_OWNER) {
        throw new ApiError(
          409,
          "GROUP_LIMIT_REACHED",
          `Mỗi tài khoản chỉ có thể tạo tối đa ${MAX_GROUPS_PER_OWNER} nhóm.`,
        );
      }
      const { rows: created } = await c.query<{ id: string; name: string; description: string }>(
        "INSERT INTO groups (name, description, created_by) VALUES ($1, $2, $3) RETURNING id, name, description",
        [body.name, body.description, userId],
      );
      const group = created[0];
      await c.query(
        "INSERT INTO group_members (group_id, user_id, role) VALUES ($1, $2, 'owner')",
        [group.id, userId],
      );
      await writeAudit(c, group.id, userId, "TẠO_NHÓM", group.id, null, {
        name: group.name,
        description: group.description,
      });
      return ok(group);
    });
  });

  // Search users by display name or handle ONLY — NEVER exposes or searches by email!
  app.get("/groups/users/search", async (req) => {
    const userId = uid(req);
    const { q } = z.strictObject({ q: z.string().trim().min(2).max(60) }).parse(req.query);
    const pattern = containsLiteral(q);
    const { rows } = await pool.query<{
      id: string;
      full_name: string;
      handle: string | null;
      avatar_url: string | null;
    }>(
      `SELECT id, full_name, handle, avatar_url
       FROM users
       WHERE id <> $1 AND is_locked = false AND role = 'user'
         AND (full_name ILIKE $2 ESCAPE '\\' OR coalesce(handle, '') ILIKE $2 ESCAPE '\\')
       ORDER BY full_name ASC
       LIMIT 8`,
      [userId, pattern],
    );
    return ok(
      rows.map((u) => ({
        id: u.id,
        fullName: u.full_name,
        handle: u.handle,
        avatarUrl: u.avatar_url,
      })),
    );
  });

  // Lightweight endpoint for pickers (GroupAssignToggle, MoveToGroupDialog, AddExpenseFlow)
  app.get("/groups/:id/members", async (req) => {
    const userId = uid(req);
    const groupId = idOf(req);
    const monthKey = z
      .strictObject({ month: month.optional() })
      .parse(req.query).month;
    return withTx(async (c) => {
      await requireMember(c, groupId, userId);
      const { rows: groupRows } = await c.query<{ id: string; name: string }>(
        "SELECT id, name FROM groups WHERE id = $1",
        [groupId],
      );
      if (!groupRows.length) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy nhóm.");
      const { rows: memberRows } = await c.query<{
        id: string;
        full_name: string;
        handle: string | null;
        avatar_url: string | null;
        role: "owner" | "member";
      }>(
        `SELECT u.id, u.full_name, u.handle, u.avatar_url, gm.role
         FROM group_members gm
         JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = $1
         ORDER BY CASE WHEN gm.role = 'owner' THEN 0 ELSE 1 END, gm.joined_at ASC`,
        [groupId],
      );
      let closed = false;
      if (monthKey) {
        const { rows: sRows } = await c.query<{ status: string }>(
          "SELECT status FROM group_month_settlements WHERE group_id = $1 AND month_key = $2",
          [groupId, monthKey],
        );
        closed = sRows[0]?.status === "CLOSED";
      }
      return ok({
        group: groupRows[0],
        month: monthKey ?? null,
        closed,
        members: memberRows.map((m) => ({
          id: m.id,
          fullName: m.full_name,
          handle: m.handle,
          avatarUrl: m.avatar_url,
          role: m.role,
        })),
      });
    });
  });

  // Group detail dashboard
  app.get("/groups/:id", async (req) => {
    const userId = uid(req);
    const groupId = idOf(req);
    const monthKey =
      z.strictObject({ month: month.optional() }).parse(req.query).month ??
      today().slice(0, 7);
    const currentMonth = today().slice(0, 7);

    return withTx(async (c) => {
      const myRole = await requireMember(c, groupId, userId);
      const { rows: groupRows } = await c.query<{
        id: string;
        name: string;
        description: string;
        created_by: string;
      }>("SELECT id, name, description, created_by FROM groups WHERE id = $1", [groupId]);
      if (!groupRows.length) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy nhóm.");
      const group = groupRows[0];

      const { rows: memberRows } = await c.query<{
        id: string;
        full_name: string;
        handle: string | null;
        avatar_url: string | null;
        role: "owner" | "member";
        joined_at: Date;
      }>(
        `SELECT u.id, u.full_name, u.handle, u.avatar_url, gm.role, gm.joined_at
         FROM group_members gm
         JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = $1
         ORDER BY CASE WHEN gm.role = 'owner' THEN 0 ELSE 1 END, gm.joined_at ASC`,
        [groupId],
      );

      const expenses = await loadMonthExpenses(c, groupId, monthKey);
      const totals = new Map<string, { paid: number; owed: number }>();
      for (const m of memberRows) totals.set(m.id, { paid: 0, owed: 0 });
      let totalSpent = 0;
      for (const e of expenses) {
        const amt = Number(e.amount);
        totalSpent += amt;
        const payerTotals = totals.get(e.paid_by) ?? { paid: 0, owed: 0 };
        payerTotals.paid += amt;
        totals.set(e.paid_by, payerTotals);
        for (const s of e.splits) {
          const st = totals.get(s.userId) ?? { paid: 0, owed: 0 };
          st.owed += s.shareAmount;
          totals.set(s.userId, st);
        }
      }

      const { rows: settRows } = await c.query<{
        status: "OPEN" | "PENDING" | "CLOSED";
        revision: number;
        fingerprint: string;
        confirmations: Record<string, { at: string }>;
        snapshot: { total?: number; count?: number; memberCount?: number; memberIds?: string[] } | null;
        closed_at: Date | null;
      }>(
        "SELECT status, revision, fingerprint, confirmations, snapshot, closed_at FROM group_month_settlements WHERE group_id = $1 AND month_key = $2",
        [groupId, monthKey],
      );
      const settRec = settRows[0];
      const revision = settRec?.revision ?? 0;
      const fingerprint = fingerprintMonth(revision, expenses);
      const closed = settRec?.status === "CLOSED";
      const same = settRec?.fingerprint === fingerprint;
      const rawConf = settRec && (closed || same) ? (settRec.confirmations ?? {}) : {};
      const snapshotMemberIds = closed && Array.isArray(settRec?.snapshot?.memberIds)
        ? settRec.snapshot!.memberIds!
        : null;
      const totalMembersAtSettlement = snapshotMemberIds
        ? snapshotMemberIds.length
        : closed && typeof settRec?.snapshot?.memberCount === "number"
          ? settRec.snapshot.memberCount
          : memberRows.length;
      const confirmations = (
        snapshotMemberIds
          ? snapshotMemberIds.filter((uid) => rawConf[uid]).map((uid) => {
              const found = memberRows.find((m) => m.id === uid);
              return { userId: uid, fullName: found?.full_name ?? "Thành viên", at: rawConf[uid].at };
            })
          : memberRows
              .filter((m) => rawConf[m.id])
              .map((m) => ({ userId: m.id, fullName: m.full_name, at: rawConf[m.id].at }))
      );

      const { rows: monthsRows } = await c.query<{ mk: string }>(
        `SELECT DISTINCT to_char(expense_date, 'YYYY-MM') AS mk
         FROM group_expenses WHERE group_id = $1
         UNION
         SELECT month_key AS mk FROM group_month_settlements WHERE group_id = $1
         ORDER BY mk DESC`,
        [groupId],
      );
      const months = Array.from(new Set([currentMonth, monthKey, ...monthsRows.map((r) => r.mk)])).sort((a, b) =>
        b.localeCompare(a),
      );

      let pendingApprovals: Array<{
        id: string;
        userId: string;
        fullName: string;
        handle: string | null;
        avatarUrl: string | null;
        createdAt: Date;
      }> = [];
      let activeLink: { id: string; expiresAt: Date } | null = null;
      if (myRole === "owner") {
        const { rows: reqRows } = await c.query<{
          id: string;
          user_id: string;
          full_name: string;
          handle: string | null;
          avatar_url: string | null;
          created_at: Date;
        }>(
          `SELECT i.id, i.target_user_id AS user_id, u.full_name, u.handle, u.avatar_url, i.created_at
           FROM group_invites i
           JOIN users u ON u.id = i.target_user_id
           WHERE i.group_id = $1 AND i.status = 'pending_approval' AND i.expires_at > now()
           ORDER BY i.created_at ASC`,
          [groupId],
        );
        pendingApprovals = reqRows.map((r) => ({
          id: r.id,
          userId: r.user_id,
          fullName: r.full_name,
          handle: r.handle,
          avatarUrl: r.avatar_url,
          createdAt: r.created_at,
        }));
        const { rows: linkRows } = await c.query<{ id: string; expires_at: Date }>(
          `SELECT id, expires_at FROM group_invites
           WHERE group_id = $1 AND type = 'link' AND status = 'pending' AND expires_at > now()
           ORDER BY created_at DESC LIMIT 1`,
          [groupId],
        );
        if (linkRows[0]) activeLink = { id: linkRows[0].id, expiresAt: linkRows[0].expires_at };
      }

      const { rows: auditRows } = await c.query<{
        id: string;
        action: string;
        actor_name: string | null;
        target_id: string;
        note: string;
        created_at: Date;
      }>(
        `SELECT a.id, a.action, u.full_name AS actor_name, a.target_id, a.note, a.created_at
         FROM group_audit_logs a
         LEFT JOIN users u ON u.id = a.actor_user_id
         WHERE a.group_id = $1
         ORDER BY a.created_at DESC
         LIMIT 40`,
        [groupId],
      );

      const { rows: unsettledRows } = await c.query<{ mk: string }>(
        `SELECT DISTINCT to_char(e.expense_date, 'YYYY-MM') AS mk
         FROM group_expenses e
         LEFT JOIN group_month_settlements s
           ON s.group_id = e.group_id AND s.month_key = to_char(e.expense_date, 'YYYY-MM')
         WHERE e.group_id = $1 AND coalesce(s.status, 'OPEN') <> 'CLOSED'
         ORDER BY mk DESC`,
        [groupId],
      );
      const unsettledMonths = unsettledRows.map((r) => r.mk);

      const { rows: activeMemberRows } = await c.query<{ user_id: string }>(
        `SELECT DISTINCT paid_by AS user_id FROM group_expenses WHERE group_id = $1
         UNION
         SELECT DISTINCT s.user_id
         FROM group_expense_splits s
         JOIN group_expenses e ON e.id = s.expense_id
         WHERE e.group_id = $1`,
        [groupId],
      );
      const membersWithExpenses = new Set(activeMemberRows.map((r) => r.user_id));

      const memberLookup = new Map(memberRows.map((m) => [m.id, m]));
      const sortedExpenses = [...expenses].sort((a, b) => {
        if (a.expense_date !== b.expense_date) return a.expense_date < b.expense_date ? 1 : -1;
        if (PERIOD_ORDER[a.period] !== PERIOD_ORDER[b.period]) return PERIOD_ORDER[b.period] - PERIOD_ORDER[a.period];
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });

      const myTotals = totals.get(userId) ?? { paid: 0, owed: 0 };
      return ok({
        group: { ...group, myRole },
        month: monthKey,
        months,
        summary: {
          totalSpent,
          expenseCount: expenses.length,
          myPaid: myTotals.paid,
          myOwed: myTotals.owed,
          myBalance: myTotals.paid - myTotals.owed,
        },
        settlement: {
          month: monthKey,
          past: monthKey < currentMonth,
          isCurrentMonth: monthKey === currentMonth,
          closed,
          fingerprint,
          revision,
          confirmations,
          totalMembers: totalMembersAtSettlement,
          myConfirmed: Boolean(rawConf[userId]),
          closedAt: settRec?.closed_at ?? null,
        },
        members: memberRows.map((m) => {
          const t = totals.get(m.id) ?? { paid: 0, owed: 0 };
          const balance = t.paid - t.owed;
          return {
            id: m.id,
            fullName: m.full_name,
            handle: m.handle,
            avatarUrl: m.avatar_url,
            role: m.role,
            hasExpenses: membersWithExpenses.has(m.id),
            paid: t.paid,
            owed: t.owed,
            balance,
            status: balance > 0 ? "Được nhận" : balance < 0 ? "Cần trả" : "Cân bằng",
          };
        }),
        expenses: sortedExpenses.map((e) => {
          const payer = memberLookup.get(e.paid_by);
          return {
            id: e.id,
            expenseDate: e.expense_date,
            period: e.period,
            periodLabel: PERIOD_LABEL[e.period],
            paidBy: e.paid_by,
            payerName: payer?.full_name ?? "Thành viên",
            payerAvatar: payer?.avatar_url ?? null,
            content: e.content,
            amount: Number(e.amount),
            splitLabel: e.split_label,
            notes: e.notes,
            splits: e.splits,
            canEdit: e.paid_by === userId && !closed,
          };
        }),
        pendingApprovals,
        activeLink,
        unsettledMonths,
        auditLogs: auditRows.map((a) => ({
          id: a.id,
          action: a.action,
          actorName: a.actor_name ?? "Hệ thống",
          targetId: a.target_id,
          note: a.note,
          createdAt: a.created_at,
        })),
      });
    });
  });

  // Add group expense
  app.post("/groups/:id/expenses", async (req) => {
    const userId = uid(req);
    const groupId = idOf(req);
    const body = z
      .strictObject({
        expenseDate: day,
        period: z.enum(PERIODS),
        content: label(200),
        amount: z.number().int().positive().max(1_000_000_000),
        splitMemberIds: z.array(z.uuid()).min(1).max(MAX_MEMBERS_PER_GROUP),
        notes: z.string().trim().max(500).optional().default(""),
      })
      .parse(req.body);

    return withTx(async (c) => {
      await requireMember(c, groupId, userId);
      await lockGroup(c, groupId);
      await requireMember(c, groupId, userId);
      const { rows: members } = await c.query<{ user_id: string; full_name: string }>(
        `SELECT gm.user_id, u.full_name
         FROM group_members gm JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = $1`,
        [groupId],
      );
      const memberMap = new Map(members.map((m) => [m.user_id, m.full_name]));
      const uniqueSplits = [...new Set(body.splitMemberIds)];
      for (const id of uniqueSplits) {
        if (!memberMap.has(id)) {
          throw new ApiError(400, "INVALID_MEMBER", "Thành viên chia tiền không thuộc nhóm.");
        }
      }
      const mk = body.expenseDate.slice(0, 7);
      await prepareMonthMutation(c, groupId, [mk], userId);
      const splitLabel =
        uniqueSplits.length === members.length
          ? "Tất cả"
          : uniqueSplits.map((id) => memberMap.get(id)!).join(" + ").slice(0, 255);
      const shares = splitAmountEvenly(body.amount, uniqueSplits);

      const { rows } = await c.query<{ id: string }>(
        `INSERT INTO group_expenses (group_id, expense_date, period, paid_by, content, amount, split_label, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [groupId, body.expenseDate, body.period, userId, body.content, body.amount, splitLabel, body.notes],
      );
      const expId = rows[0].id;
      await insertSplitsBatch(c, expId, uniqueSplits, shares);
      await writeAudit(
        c,
        groupId,
        userId,
        "THÊM",
        expId,
        null,
        {
          expenseDate: body.expenseDate,
          period: PERIOD_LABEL[body.period],
          content: body.content,
          amount: body.amount,
          splitLabel,
        },
        `${body.content} · ${body.amount.toLocaleString("vi-VN")}đ`,
      );
      return ok({ id: expId });
    });
  });

  // Update group expense (ONLY payer can edit!)
  app.patch("/groups/:id/expenses/:expenseId", async (req) => {
    const userId = uid(req);
    const { id: groupId, expenseId } = z
      .strictObject({ id: z.uuid(), expenseId: z.uuid() })
      .parse(req.params);
    const body = z
      .strictObject({
        expenseDate: day,
        period: z.enum(PERIODS),
        content: label(200),
        amount: z.number().int().positive().max(1_000_000_000),
        splitMemberIds: z.array(z.uuid()).min(1).max(MAX_MEMBERS_PER_GROUP),
        notes: z.string().trim().max(500).optional().default(""),
      })
      .parse(req.body);

    return withTx(async (c) => {
      await requireMember(c, groupId, userId);
      await lockGroup(c, groupId);
      await requireMember(c, groupId, userId);
      const { rows: existing } = await c.query<{
        id: string;
        expense_date: string;
        period: Period;
        paid_by: string;
        content: string;
        amount: string;
        split_label: string;
        notes: string;
      }>(
        `SELECT id, to_char(expense_date, 'YYYY-MM-DD') AS expense_date, period, paid_by, content, amount::text, split_label, notes
         FROM group_expenses WHERE id = $1 AND group_id = $2 FOR UPDATE`,
        [expenseId, groupId],
      );
      const old = existing[0];
      if (!old) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy khoản chi.");
      if (old.paid_by !== userId) {
        throw new ApiError(403, "FORBIDDEN", "Bạn chỉ được sửa khoản chi do mình tạo.");
      }

      const { rows: members } = await c.query<{ user_id: string; full_name: string }>(
        `SELECT gm.user_id, u.full_name
         FROM group_members gm JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = $1`,
        [groupId],
      );
      const memberMap = new Map(members.map((m) => [m.user_id, m.full_name]));
      const uniqueSplits = [...new Set(body.splitMemberIds)];
      for (const id of uniqueSplits) {
        if (!memberMap.has(id)) {
          throw new ApiError(400, "INVALID_MEMBER", "Thành viên chia tiền không thuộc nhóm.");
        }
      }
      await prepareMonthMutation(
        c,
        groupId,
        [old.expense_date.slice(0, 7), body.expenseDate.slice(0, 7)],
        userId,
      );
      const splitLabel =
        uniqueSplits.length === members.length
          ? "Tất cả"
          : uniqueSplits.map((id) => memberMap.get(id)!).join(" + ").slice(0, 255);
      const shares = splitAmountEvenly(body.amount, uniqueSplits);

      await c.query(
        `UPDATE group_expenses
         SET expense_date = $3, period = $4, content = $5, amount = $6, split_label = $7, notes = $8, updated_at = now()
         WHERE id = $1 AND group_id = $2`,
        [expenseId, groupId, body.expenseDate, body.period, body.content, body.amount, splitLabel, body.notes],
      );
      await c.query("DELETE FROM group_expense_splits WHERE expense_id = $1", [expenseId]);
      await insertSplitsBatch(c, expenseId, uniqueSplits, shares);
      await writeAudit(
        c,
        groupId,
        userId,
        "SỬA",
        expenseId,
        {
          expenseDate: old.expense_date,
          period: PERIOD_LABEL[old.period],
          content: old.content,
          amount: Number(old.amount),
          splitLabel: old.split_label,
        },
        {
          expenseDate: body.expenseDate,
          period: PERIOD_LABEL[body.period],
          content: body.content,
          amount: body.amount,
          splitLabel,
        },
        `${body.content} · ${Number(old.amount).toLocaleString("vi-VN")}đ → ${body.amount.toLocaleString("vi-VN")}đ`,
      );
      return ok({ id: expenseId });
    });
  });

  // Delete group expense (ONLY payer can delete!)
  app.delete("/groups/:id/expenses/:expenseId", async (req) => {
    const userId = uid(req);
    const { id: groupId, expenseId } = z
      .strictObject({ id: z.uuid(), expenseId: z.uuid() })
      .parse(req.params);
    return withTx(async (c) => {
      await requireMember(c, groupId, userId);
      await lockGroup(c, groupId);
      await requireMember(c, groupId, userId);
      await lockGroup(c, groupId);
      await requireMember(c, groupId, userId);
      const { rows: existing } = await c.query<{
        id: string;
        expense_date: string;
        period: Period;
        paid_by: string;
        content: string;
        amount: string;
        split_label: string;
      }>(
        `SELECT id, to_char(expense_date, 'YYYY-MM-DD') AS expense_date, period, paid_by, content, amount::text, split_label
         FROM group_expenses WHERE id = $1 AND group_id = $2 FOR UPDATE`,
        [expenseId, groupId],
      );
      const old = existing[0];
      if (!old) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy khoản chi.");
      if (old.paid_by !== userId) {
        throw new ApiError(403, "FORBIDDEN", "Bạn chỉ được xóa khoản chi do mình tạo.");
      }
      await prepareMonthMutation(c, groupId, [old.expense_date.slice(0, 7)], userId);
      await c.query("DELETE FROM group_expenses WHERE id = $1 AND group_id = $2", [expenseId, groupId]);
      await writeAudit(
        c,
        groupId,
        userId,
        "XÓA",
        expenseId,
        {
          expenseDate: old.expense_date,
          period: PERIOD_LABEL[old.period],
          content: old.content,
          amount: Number(old.amount),
          splitLabel: old.split_label,
        },
        null,
        `${old.content} · ${Number(old.amount).toLocaleString("vi-VN")}đ`,
      );
      return ok({ deleted: true });
    });
  });

  // Create / rotate 7-day invite link (owner only)
  app.post("/groups/:id/invites/link", async (req) => {
    const userId = uid(req);
    const groupId = idOf(req);
    return withTx(async (c) => {
      await requireOwner(c, groupId, userId);
      await c.query(
        "UPDATE group_invites SET status = 'revoked', updated_at = now() WHERE group_id = $1 AND type = 'link' AND status = 'pending'",
        [groupId],
      );
      const token = randomBytes(24).toString("base64url");
      const expiresAt = new Date(Date.now() + 7 * 86400_000);
      await c.query(
        `INSERT INTO group_invites (group_id, invited_by, type, token_hash, status, expires_at)
         VALUES ($1, $2, 'link', $3, 'pending', $4)`,
        [groupId, userId, sha256(token), expiresAt],
      );
      await writeAudit(c, groupId, userId, "TẠO_LINK_MỜI", "", null, null, "Hạn 7 ngày (cần duyệt khi xin vào)");
      return ok({ token, path: `/invite/${token}`, expiresAt });
    });
  });

  app.delete("/groups/:id/invites/link", async (req) => {
    const userId = uid(req);
    const groupId = idOf(req);
    return withTx(async (c) => {
      await requireOwner(c, groupId, userId);
      await c.query(
        "UPDATE group_invites SET status = 'revoked', updated_at = now() WHERE group_id = $1 AND type = 'link' AND status = 'pending'",
        [groupId],
      );
      await writeAudit(c, groupId, userId, "THU_HỒI_LINK", "", null, null, "Đã thu hồi link mời hiện tại");
      return ok({ revoked: true });
    });
  });

  // Invite by user ID (from display name / handle search)
  app.post("/groups/:id/invites/user", async (req) => {
    const userId = uid(req);
    const groupId = idOf(req);
    const { targetUserId } = z.strictObject({ targetUserId: z.uuid() }).parse(req.body);
    let emailPayload: { to: string; groupName: string; inviterName: string } | null = null;
    await withTx(async (c) => {
      await requireMember(c, groupId, userId);
      const { rows: cnt } = await c.query<{ c: string }>(
        "SELECT count(*)::text AS c FROM group_members WHERE group_id = $1",
        [groupId],
      );
      if (Number(cnt[0].c) >= MAX_MEMBERS_PER_GROUP) {
        throw new ApiError(409, "GROUP_MEMBER_LIMIT", `Nhóm đã đạt tối đa ${MAX_MEMBERS_PER_GROUP} thành viên.`);
      }
      const { rows: already } = await c.query(
        "SELECT 1 FROM group_members WHERE group_id = $1 AND user_id = $2",
        [groupId, targetUserId],
      );
      if (already.length) {
        throw new ApiError(409, "ALREADY_MEMBER", "Người này đã ở trong nhóm.");
      }
      const { rows: target } = await c.query<{ id: string; email: string; full_name: string }>(
        "SELECT id, email, full_name FROM users WHERE id = $1 AND is_locked = false AND role = 'user'",
        [targetUserId],
      );
      if (!target.length) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy người dùng.");
      const { rows: existing } = await c.query(
        "SELECT 1 FROM group_invites WHERE group_id = $1 AND target_user_id = $2 AND status = 'pending' AND expires_at > now()",
        [groupId, targetUserId],
      );
      if (!existing.length) {
        await c.query(
          `INSERT INTO group_invites (group_id, invited_by, type, target_user_id, status, expires_at)
           VALUES ($1, $2, 'user', $3, 'pending', $4)`,
          [groupId, userId, targetUserId, new Date(Date.now() + 7 * 86400_000)],
        );
        const { rows: g } = await c.query<{ name: string }>("SELECT name FROM groups WHERE id = $1", [groupId]);
        const me = await getUserBasics(c, userId);
        await writeAudit(c, groupId, userId, "MỜI_THÀNH_VIÊN", targetUserId, null, null, `Mời ${target[0].full_name}`);
        emailPayload = { to: target[0].email, groupName: g[0].name, inviterName: me.fullName };
      }
    });
    if (emailPayload && mailAvailable()) {
      const { to, groupName, inviterName } = emailPayload;
      await deliver(
        to,
        `Lời mời tham gia nhóm "${groupName}" trên Gọn`,
        `${inviterName} đã mời bạn tham gia nhóm chi tiêu "${groupName}". Mở Gọn → Chi tiêu → Nhóm chi tiêu để chấp nhận hoặc từ chối.`,
        `group-invite-${groupId}-${targetUserId}-${Date.now()}`,
      ).catch(() => undefined);
    }
    return ok({ sent: true });
  });

  // Invite directly by email (ANTI-ENUMERATION: always returns same safe message!)
  app.post("/groups/:id/invites/email", async (req) => {
    const userId = uid(req);
    const groupId = idOf(req);
    const { email } = z
      .strictObject({ email: z.email().max(255).transform((v) => v.toLowerCase()) })
      .parse(req.body);
    let emailPayload: { to: string; groupName: string } | null = null;
    await withTx(async (c) => {
      await requireMember(c, groupId, userId);
      await lockGroup(c, groupId);
      const { rows: cnt } = await c.query<{ c: string }>(
        "SELECT count(*)::text AS c FROM group_members WHERE group_id = $1",
        [groupId],
      );
      if (Number(cnt[0].c) >= MAX_MEMBERS_PER_GROUP) {
        throw new ApiError(409, "GROUP_MEMBER_LIMIT", `Nhóm đã đạt tối đa ${MAX_MEMBERS_PER_GROUP} thành viên.`);
      }
      const { rows: g } = await c.query<{ name: string }>("SELECT name FROM groups WHERE id = $1", [groupId]);
      const { rows: target } = await c.query<{ id: string }>(
        "SELECT id FROM users WHERE lower(email) = $1 AND is_locked = false",
        [email],
      );
      const existingMember = target[0]
        ? (await c.query("SELECT 1 FROM group_members WHERE group_id = $1 AND user_id = $2", [groupId, target[0].id]))
            .rows.length > 0
        : false;
      if (!existingMember) {
        const { rows: dup } = await c.query(
          "SELECT 1 FROM group_invites WHERE group_id = $1 AND lower(target_email) = $2 AND status = 'pending' AND expires_at > now()",
          [groupId, email],
        );
        if (!dup.length) {
          await c.query(
            `INSERT INTO group_invites (group_id, invited_by, type, target_user_id, target_email, status, expires_at)
             VALUES ($1, $2, 'email', $3, $4, 'pending', $5)`,
            [groupId, userId, target[0]?.id ?? null, email, new Date(Date.now() + 7 * 86400_000)],
          );
          await writeAudit(c, groupId, userId, "MỜI_EMAIL", "", null, null, "Đã gửi lời mời qua email");
        }
        emailPayload = { to: email, groupName: g[0].name };
      }
    });
    if (emailPayload && mailAvailable()) {
      const me = await getUserBasics(pool, userId);
      const { to, groupName } = emailPayload;
      await deliver(
        to,
        `Lời mời tham gia nhóm "${groupName}" trên Gọn`,
        `${me.fullName} đã mời bạn tham gia nhóm chi tiêu "${groupName}". Đăng nhập Gọn bằng Google (${to}) → Chi tiêu → Nhóm chi tiêu để xem lời mời.`,
        `group-email-invite-${groupId}-${sha256(to)}-${today()}`,
      ).catch(() => undefined);
    }
    return ok({
      message: "Đã gửi lời mời nếu địa chỉ email hợp lệ.",
    });
  });

  // Preview link invite (no emails or member list leaked)
  app.get("/invites/:token", async (req) => {
    const userId = uid(req);
    const { token } = z.strictObject({ token: z.string().min(10).max(120) }).parse(req.params);
    const { rows } = await pool.query<{
      group_id: string;
      group_name: string;
      inviter_name: string;
      member_count: string;
      expires_at: Date;
    }>(
      `SELECT i.group_id, g.name AS group_name, u.full_name AS inviter_name,
              (SELECT count(*)::text FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
              i.expires_at
       FROM group_invites i
       JOIN groups g ON g.id = i.group_id
       JOIN users u ON u.id = i.invited_by
       WHERE i.type = 'link' AND i.token_hash = $1 AND i.status = 'pending' AND i.expires_at > now()`,
      [sha256(token)],
    );
    const info = rows[0];
    if (!info) {
      throw new ApiError(404, "INVITE_INVALID", "Link mời không hợp lệ hoặc đã hết hạn.");
    }
    const { rows: mem } = await pool.query(
      "SELECT 1 FROM group_members WHERE group_id = $1 AND user_id = $2",
      [info.group_id, userId],
    );
    const { rows: reqRow } = await pool.query(
      "SELECT status FROM group_invites WHERE group_id = $1 AND target_user_id = $2 AND status = 'pending_approval'",
      [info.group_id, userId],
    );
    return ok({
      groupId: info.group_id,
      groupName: info.group_name,
      inviterName: info.inviter_name,
      memberCount: Number(info.member_count),
      expiresAt: info.expires_at,
      alreadyMember: mem.length > 0,
      alreadyRequested: reqRow.length > 0,
    });
  });

  // Request to join via invite link (REQUIRES owner approval!)
  app.post("/invites/:token/request", async (req) => {
    const userId = uid(req);
    const { token } = z.strictObject({ token: z.string().min(10).max(120) }).parse(req.params);
    return withTx(async (c) => {
      const { rows } = await c.query<{ group_id: string; invited_by: string }>(
        `SELECT group_id, invited_by FROM group_invites
         WHERE type = 'link' AND token_hash = $1 AND status = 'pending' AND expires_at > now()`,
        [sha256(token)],
      );
      if (!rows.length) {
        throw new ApiError(404, "INVITE_INVALID", "Link mời không hợp lệ hoặc đã hết hạn.");
      }
      const { group_id: groupId, invited_by: invitedBy } = rows[0];
      const { rows: mem } = await c.query(
        "SELECT 1 FROM group_members WHERE group_id = $1 AND user_id = $2",
        [groupId, userId],
      );
      if (mem.length) return ok({ status: "already_member", groupId });
      const { rows: cnt } = await c.query<{ c: string }>(
        "SELECT count(*)::text AS c FROM group_members WHERE group_id = $1",
        [groupId],
      );
      if (Number(cnt[0].c) >= MAX_MEMBERS_PER_GROUP) {
        throw new ApiError(409, "GROUP_MEMBER_LIMIT", `Nhóm đã đạt tối đa ${MAX_MEMBERS_PER_GROUP} thành viên.`);
      }
      const { rows: dup } = await c.query(
        "SELECT 1 FROM group_invites WHERE group_id = $1 AND target_user_id = $2 AND status = 'pending_approval' AND expires_at > now()",
        [groupId, userId],
      );
      if (!dup.length) {
        const me = await getUserBasics(c, userId);
        await c.query(
          `INSERT INTO group_invites (group_id, invited_by, type, target_user_id, status, expires_at)
           VALUES ($1, $2, 'link', $3, 'pending_approval', $4)`,
          [groupId, invitedBy, userId, new Date(Date.now() + 7 * 86400_000)],
        );
        await writeAudit(c, groupId, userId, "XIN_VÀO_NHÓM", userId, null, null, `${me.fullName} xin tham gia qua link`);
      }
      return ok({ status: "pending_approval", groupId });
    });
  });

  // Owner approves / declines join request from link
  app.post("/groups/:id/invites/:inviteId/approve", async (req) => {
    const userId = uid(req);
    const { id: groupId, inviteId } = z
      .strictObject({ id: z.uuid(), inviteId: z.uuid() })
      .parse(req.params);
    return withTx(async (c) => {
      await requireOwner(c, groupId, userId);
      await lockGroup(c, groupId);
      const { rows } = await c.query<{ target_user_id: string; full_name: string }>(
        `SELECT i.target_user_id, u.full_name
         FROM group_invites i JOIN users u ON u.id = i.target_user_id
         WHERE i.id = $1 AND i.group_id = $2 AND i.status = 'pending_approval' AND i.expires_at > now()
         FOR UPDATE OF i`,
        [inviteId, groupId],
      );
      if (!rows.length) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy yêu cầu tham gia.");
      const { rows: cnt } = await c.query<{ c: string }>(
        "SELECT count(*)::text AS c FROM group_members WHERE group_id = $1",
        [groupId],
      );
      if (Number(cnt[0].c) >= MAX_MEMBERS_PER_GROUP) {
        throw new ApiError(409, "GROUP_MEMBER_LIMIT", `Nhóm đã đạt tối đa ${MAX_MEMBERS_PER_GROUP} thành viên.`);
      }
      await c.query(
        "INSERT INTO group_members (group_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING",
        [groupId, rows[0].target_user_id],
      );
      await c.query("UPDATE group_invites SET status = 'accepted', updated_at = now() WHERE id = $1", [inviteId]);
      await resetPendingSettlements(c, groupId, userId);
      await writeAudit(c, groupId, userId, "DUYỆT_THÀNH_VIÊN", rows[0].target_user_id, null, null, `Duyệt ${rows[0].full_name} vào nhóm`);
      return ok({ approved: true });
    });
  });

  app.post("/groups/:id/invites/:inviteId/decline", async (req) => {
    const userId = uid(req);
    const { id: groupId, inviteId } = z
      .strictObject({ id: z.uuid(), inviteId: z.uuid() })
      .parse(req.params);
    return withTx(async (c) => {
      await requireOwner(c, groupId, userId);
      await c.query(
        "UPDATE group_invites SET status = 'declined', updated_at = now() WHERE id = $1 AND group_id = $2 AND status = 'pending_approval'",
        [inviteId, groupId],
      );
      return ok({ declined: true });
    });
  });

  // Invited user accepts / declines a direct user/email invite
  app.post("/invites/me/:inviteId/accept", async (req) => {
    const userId = uid(req);
    const { inviteId } = z.strictObject({ inviteId: z.uuid() }).parse(req.params);
    return withTx(async (c) => {
      const me = await getUserBasics(c, userId);
      const { rows } = await c.query<{ id: string; group_id: string }>(
        `SELECT id, group_id FROM group_invites
         WHERE id = $1 AND status = 'pending' AND expires_at > now()
           AND (target_user_id = $2 OR lower(target_email) = lower($3))
         FOR UPDATE`,
        [inviteId, userId, me.email],
      );
      if (!rows.length) throw new ApiError(404, "NOT_FOUND", "Lời mời không tồn tại hoặc đã hết hạn.");
      const groupId = rows[0].group_id;
      await lockGroup(c, groupId);
      const { rows: cnt } = await c.query<{ c: string }>(
        "SELECT count(*)::text AS c FROM group_members WHERE group_id = $1",
        [groupId],
      );
      if (Number(cnt[0].c) >= MAX_MEMBERS_PER_GROUP) {
        throw new ApiError(409, "GROUP_MEMBER_LIMIT", `Nhóm đã đạt tối đa ${MAX_MEMBERS_PER_GROUP} thành viên.`);
      }
      await c.query(
        "INSERT INTO group_members (group_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING",
        [groupId, userId],
      );
      await c.query("UPDATE group_invites SET status = 'accepted', updated_at = now() WHERE id = $1", [inviteId]);
      await resetPendingSettlements(c, groupId, userId);
      await writeAudit(c, groupId, userId, "VÀO_NHÓM", userId, null, null, `${me.fullName} đã tham gia nhóm`);
      return ok({ groupId });
    });
  });

  app.post("/invites/me/:inviteId/decline", async (req) => {
    const userId = uid(req);
    const me = await getUserBasics(pool, userId);
    const { inviteId } = z.strictObject({ inviteId: z.uuid() }).parse(req.params);
    await pool.query(
      `UPDATE group_invites SET status = 'declined', updated_at = now()
       WHERE id = $1 AND status = 'pending' AND (target_user_id = $2 OR lower(target_email) = lower($3))`,
      [inviteId, userId, me.email],
    );
    return ok({ declined: true });
  });

  // Confirm month settlement (past OR current month; requires all members confirming the exact same snapshot!)
  app.post("/groups/:id/settlements/confirm", async (req) => {
    const userId = uid(req);
    const groupId = idOf(req);
    const { monthKey, expectedFingerprint } = z
      .strictObject({ monthKey: month, expectedFingerprint: z.string().min(16).max(64) })
      .parse(req.body);
    return withTx(async (c) => {
      await requireMember(c, groupId, userId);
      await lockGroup(c, groupId);
      const { rows: memberRows } = await c.query<{ user_id: string }>(
        "SELECT user_id FROM group_members WHERE group_id = $1",
        [groupId],
      );
      const expenses = await loadMonthExpenses(c, groupId, monthKey);
      if (!expenses.length) {
        throw new ApiError(400, "EMPTY_MONTH", "Tháng này chưa có khoản chi để quyết toán.");
      }
      await c.query(
        `INSERT INTO group_month_settlements (group_id, month_key, status, revision, confirmations, updated_by, updated_at)
         VALUES ($1, $2, 'OPEN', 0, '{}'::jsonb, $3, now())
         ON CONFLICT (group_id, month_key) DO NOTHING`,
        [groupId, monthKey, userId],
      );
      const { rows: settRows } = await c.query<{
        status: "OPEN" | "PENDING" | "CLOSED";
        revision: number;
        fingerprint: string;
        confirmations: Record<string, { at: string }>;
      }>(
        "SELECT status, revision, fingerprint, confirmations FROM group_month_settlements WHERE group_id = $1 AND month_key = $2 FOR UPDATE",
        [groupId, monthKey],
      );
      const rec = settRows[0];
      if (rec.status === "CLOSED") {
        throw new ApiError(409, "MONTH_CLOSED", "Tháng này đã quyết toán xong.");
      }
      const fp = fingerprintMonth(rec.revision, expenses);
      if (expectedFingerprint !== fp) {
        throw new ApiError(409, "STALE_DATA", "Dữ liệu đã thay đổi. Vui lòng tải lại số mới trước khi xác nhận.");
      }
      const confirmations = rec.fingerprint === fp ? { ...(rec.confirmations ?? {}) } : {};
      if (confirmations[userId]) {
        throw new ApiError(409, "ALREADY_CONFIRMED", "Bạn đã xác nhận quyết toán tháng này rồi.");
      }
      const atStr = new Intl.DateTimeFormat("vi-VN", {
        timeZone: env.APP_TIMEZONE,
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date());
      confirmations[userId] = { at: atStr };
      const allConfirmed = memberRows.every((m) => Boolean(confirmations[m.user_id]));
      const nextStatus = allConfirmed ? "CLOSED" : "PENDING";
      const closedAt = allConfirmed ? new Date() : null;
      const total = expenses.reduce((sum, e) => sum + Number(e.amount), 0);
      await c.query(
        `UPDATE group_month_settlements
         SET status = $3, fingerprint = $4, confirmations = $5::jsonb,
             snapshot = $6::jsonb, closed_at = $7,
             updated_by = $8, updated_at = now()
         WHERE group_id = $1 AND month_key = $2`,
        [
          groupId,
          monthKey,
          nextStatus,
          fp,
          JSON.stringify(confirmations),
          allConfirmed
            ? JSON.stringify({
                total,
                count: expenses.length,
                memberCount: memberRows.length,
                memberIds: memberRows.map((m) => m.user_id),
              })
            : null,
          closedAt,
          userId,
        ],
      );
      await writeAudit(
        c,
        groupId,
        userId,
        allConfirmed ? "CHỐT_QT" : "XÁC_NHẬN_QT",
        monthKey,
        null,
        { confirmationsCount: Object.keys(confirmations).length, totalMembers: memberRows.length },
        allConfirmed
          ? `Đủ ${memberRows.length}/${memberRows.length} xác nhận · Khóa tháng ${monthKey}`
          : `Đã xác nhận tháng ${monthKey} (${Object.keys(confirmations).length}/${memberRows.length})`,
      );
      return ok({ closed: allConfirmed, confirmationsCount: Object.keys(confirmations).length });
    });
  });

  // Reopen closed month (OWNER ONLY, requires reason 3..500 chars)
  app.post("/groups/:id/settlements/reopen", async (req) => {
    const userId = uid(req);
    const groupId = idOf(req);
    const { monthKey, reason } = z
      .strictObject({
        monthKey: month,
        reason: z.string().trim().min(3).max(500),
      })
      .parse(req.body);
    return withTx(async (c) => {
      await requireOwner(c, groupId, userId);
      await lockGroup(c, groupId);
      const { rows } = await c.query(
        `UPDATE group_month_settlements
         SET status = 'OPEN', revision = revision + 1, fingerprint = '', confirmations = '{}'::jsonb,
             snapshot = NULL, closed_at = NULL, updated_by = $3, updated_at = now()
         WHERE group_id = $1 AND month_key = $2 AND status = 'CLOSED'
         RETURNING group_id`,
        [groupId, monthKey, userId],
      );
      if (!rows.length) {
        throw new ApiError(409, "MONTH_NOT_CLOSED", "Chỉ có thể mở lại tháng đã quyết toán.");
      }
      await writeAudit(c, groupId, userId, "MỞ_LẠI_THÁNG", monthKey, null, null, reason);
      return ok({ reopened: true });
    });
  });

  // Remove a member (OWNER ONLY — blocked if member has any expense or split history)
  app.delete("/groups/:id/members/:memberId", async (req) => {
    const userId = uid(req);
    const groupId = idOf(req);
    const { memberId } = z.object({ memberId: z.uuid() }).parse(req.params);
    if (memberId === userId) {
      throw new ApiError(
        400,
        "CANNOT_REMOVE_OWNER",
        "Trưởng nhóm không thể tự xóa chính mình khỏi nhóm.",
      );
    }
    return withTx(async (c) => {
      await requireOwner(c, groupId, userId);
      await lockGroup(c, groupId);
      const { rows: targetRows } = await c.query<{
        role: "owner" | "member";
        full_name: string;
      }>(
        `SELECT gm.role, u.full_name
         FROM group_members gm
         JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = $1 AND gm.user_id = $2
         FOR UPDATE OF gm`,
        [groupId, memberId],
      );
      if (!targetRows.length) {
        throw new ApiError(404, "NOT_FOUND", "Không tìm thấy thành viên trong nhóm.");
      }
      if (targetRows[0].role === "owner") {
        throw new ApiError(400, "CANNOT_REMOVE_OWNER", "Không thể xóa trưởng nhóm.");
      }
      const { rows: histRows } = await c.query<{ has_hist: boolean }>(
        `SELECT (
           EXISTS (SELECT 1 FROM group_expenses WHERE group_id = $1 AND paid_by = $2)
           OR EXISTS (
             SELECT 1 FROM group_expense_splits s
             JOIN group_expenses e ON e.id = s.expense_id
             WHERE e.group_id = $1 AND s.user_id = $2
           )
         ) AS has_hist`,
        [groupId, memberId],
      );
      if (histRows[0]?.has_hist) {
        throw new ApiError(
          409,
          "MEMBER_HAS_EXPENSES",
          "Không thể xóa thành viên đã có khoản chi hoặc phần chia trong nhóm để tránh sai lệch sổ sách và quyết toán.",
        );
      }
      await c.query(
        "DELETE FROM group_members WHERE group_id = $1 AND user_id = $2",
        [groupId, memberId],
      );
      await c.query(
        `UPDATE group_invites
         SET status = 'revoked', updated_at = now()
         WHERE group_id = $1 AND target_user_id = $2 AND status IN ('pending', 'pending_approval')`,
        [groupId, memberId],
      );
      await resetPendingSettlements(c, groupId, userId);
      await writeAudit(
        c,
        groupId,
        userId,
        "XÓA_THÀNH_VIÊN",
        memberId,
        { fullName: targetRows[0].full_name },
        null,
        `Đã xóa ${targetRows[0].full_name} khỏi nhóm`,
      );
      return ok({ removed: true });
    });
  });

  // Delete group permanently (OWNER ONLY — requires all expense months to be CLOSED)
  app.delete("/groups/:id", async (req) => {
    const userId = uid(req);
    const groupId = idOf(req);
    return withTx(async (c) => {
      await requireOwner(c, groupId, userId);
      await lockGroup(c, groupId);
      await requireOwner(c, groupId, userId);
      const { rows: unsettledRows } = await c.query<{ mk: string }>(
        `SELECT DISTINCT to_char(e.expense_date, 'YYYY-MM') AS mk
         FROM group_expenses e
         LEFT JOIN group_month_settlements s
           ON s.group_id = e.group_id AND s.month_key = to_char(e.expense_date, 'YYYY-MM')
         WHERE e.group_id = $1 AND coalesce(s.status, 'OPEN') <> 'CLOSED'
         ORDER BY mk DESC`,
        [groupId],
      );
      if (unsettledRows.length > 0) {
        const list = unsettledRows
          .map((r) => `${r.mk.slice(5)}/${r.mk.slice(0, 4)}`)
          .join(", ");
        throw new ApiError(
          409,
          "UNSETTLED_MONTHS",
          `Chưa thể xóa nhóm vì còn các tháng chưa quyết toán: ${list}. Tất cả thành viên cần xác nhận quyết toán hết trước khi xóa.`,
        );
      }
      const { rows } = await c.query(
        "DELETE FROM groups WHERE id = $1 RETURNING id",
        [groupId],
      );
      if (!rows.length) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy nhóm.");
      return ok({ deleted: true });
    });
  });

  // Cut part (or all) of an existing personal expense into a group atomically
  app.post("/transactions/:id/move-to-group", async (req) => {
    const userId = uid(req);
    const txId = idOf(req);
    const body = z
      .strictObject({
        groupId: z.uuid(),
        transferAmount: z.number().int().positive().max(1_000_000_000),
        expenseDate: day,
        period: z.enum(PERIODS),
        content: label(200),
        splitMemberIds: z.array(z.uuid()).min(1).max(MAX_MEMBERS_PER_GROUP),
        selectedItemIndexes: z.array(z.number().int().min(0).max(500)).optional(),
        expectedAmount: z.number().int().positive().max(1_000_000_000).optional(),
        expectedItemsCount: z.number().int().min(0).max(500).optional(),
        idempotencyKey: z.string().trim().min(8).max(80).optional(),
        notes: z.string().trim().max(500).optional().default(""),
      })
      .parse(req.body);

    const result = await withTx(async (c) => {
      // Lock the group first in the same order as add/edit/delete/remove-member/delete-group.
      await requireMember(c, body.groupId, userId);
      await lockGroup(c, body.groupId);
      await requireMember(c, body.groupId, userId);

      // Idempotency guard: if this exact split request already succeeded, return its result without double-deducting.
      if (body.idempotencyKey) {
        const { rows: prevRows } = await c.query<{
          target_id: string;
          after_snapshot: { amount?: number; remainingAmount?: number } | null;
        }>(
          `SELECT target_id, after_snapshot
           FROM group_audit_logs
           WHERE group_id = $1 AND actor_user_id = $2
             AND action = 'CẮT_TỪ_SỔ_CHI'
             AND after_snapshot->>'idempotencyKey' = $3
           ORDER BY created_at DESC LIMIT 1`,
          [body.groupId, userId, body.idempotencyKey],
        );
        if (prevRows[0]) {
          const snap = prevRows[0].after_snapshot ?? {};
          const prevRemaining = Number(snap.remainingAmount ?? 0);
          return {
            groupId: body.groupId,
            groupExpenseId: prevRows[0].target_id,
            transferAmount: Number(snap.amount ?? body.transferAmount),
            remainingAmount: prevRemaining,
            deletedPersonal: prevRemaining === 0,
          };
        }
      }

      const { rows: txRows } = await c.query<{
        id: string;
        amount: string;
        direction: string;
        status: string;
        transaction_date: Date;
        description: string;
        receipt_details: {
          merchant?: string;
          items?: Array<{ name: string; quantity?: number; amount: number }>;
          note?: string;
        } | null;
        sepay_tx_id: string | null;
      }>(
        `SELECT id, amount::text, direction, status, transaction_date, description, receipt_details, sepay_tx_id::text
         FROM transactions
         WHERE id = $1 AND user_id = $2
         FOR UPDATE`,
        [txId, userId],
      );
      const personal = txRows[0];
      if (!personal) {
        throw new ApiError(404, "NOT_FOUND", "Không tìm thấy khoản chi cá nhân.");
      }
      if (personal.direction !== "out" || personal.status === "cancelled") {
        throw new ApiError(400, "INVALID_TRANSACTION", "Chỉ có thể tách khoản chi đang hiệu lực.");
      }
      if (personal.status === "pending") {
        throw new ApiError(
          400,
          "PENDING_TRANSACTION",
          "Khoản chi đang chờ xác nhận ngân hàng, chưa thể tách sang nhóm.",
        );
      }
      requireOpenPeriod(personal.transaction_date);

      const originalAmount = Number(personal.amount);
      const rawItems = Array.isArray(personal.receipt_details?.items)
        ? personal.receipt_details!.items!
        : [];
      if (body.expectedAmount !== undefined && body.expectedAmount !== originalAmount) {
        throw new ApiError(
          409,
          "STALE_DATA",
          "Số tiền khoản chi cá nhân đã thay đổi. Vui lòng mở lại trước khi tách.",
        );
      }
      if (body.expectedItemsCount !== undefined && body.expectedItemsCount !== rawItems.length) {
        throw new ApiError(
          409,
          "STALE_DATA",
          "Danh sách món trên hóa đơn đã thay đổi. Vui lòng mở lại trước khi tách.",
        );
      }

      // Compute transfer amount and updated receipt_details cleanly on the server.
      let groupNotes = body.notes;
      let nextReceiptDetails = personal.receipt_details;
      let hasReceiptUpdate = false;
      let transferAmount = body.transferAmount;

      if (body.selectedItemIndexes !== undefined) {
        const pickedList = body.selectedItemIndexes;
        const picked = new Set(pickedList);
        if (picked.size !== pickedList.length || picked.size === 0) {
          throw new ApiError(400, "INVALID_ITEMS", "Danh sách món được chọn không hợp lệ.");
        }
        for (const idx of picked) {
          if (idx < 0 || idx >= rawItems.length) {
            throw new ApiError(
              409,
              "STALE_DATA",
              "Chỉ số món trên hóa đơn không còn hợp lệ. Vui lòng tải lại hóa đơn.",
            );
          }
        }
        const movedItems = rawItems.filter((_, idx) => picked.has(idx));
        const keptItems = rawItems.filter((_, idx) => !picked.has(idx));
        const serverSum = movedItems.reduce(
          (sum, it) => sum + Math.round(Number(it.amount || 0)),
          0,
        );
        if (serverSum <= 0) {
          throw new ApiError(400, "INVALID_ITEMS", "Tổng các món chọn phải lớn hơn 0đ.");
        }
        if (serverSum !== body.transferAmount) {
          throw new ApiError(
            409,
            "AMOUNT_MISMATCH",
            "Tổng tiền các món đã thay đổi. Vui lòng mở lại hóa đơn để tách.",
          );
        }
        transferAmount = serverSum;
        const movedSummary = movedItems
          .map((it) =>
            it.quantity && it.quantity > 1
              ? `${it.name} x${it.quantity} (${Number(it.amount).toLocaleString("vi-VN")}đ)`
              : `${it.name} (${Number(it.amount).toLocaleString("vi-VN")}đ)`,
          )
          .join(", ");
        if (!groupNotes) {
          groupNotes = movedSummary.slice(0, 500);
        }
        nextReceiptDetails =
          keptItems.length > 0 || personal.receipt_details?.merchant || personal.receipt_details?.note
            ? {
                ...(personal.receipt_details?.merchant
                  ? { merchant: personal.receipt_details.merchant }
                  : {}),
                ...(personal.receipt_details?.note
                  ? { note: personal.receipt_details.note }
                  : {}),
                items: keptItems,
              }
            : null;
        hasReceiptUpdate = true;
      }

      if (transferAmount > originalAmount) {
        throw new ApiError(
          400,
          "AMOUNT_EXCEEDS_ORIGINAL",
          `Số tiền tách sang nhóm không được vượt quá khoản chi gốc (${originalAmount.toLocaleString("vi-VN")}đ).`,
        );
      }
      const remainingAmount = originalAmount - transferAmount;

      // L04: When splitting by manual amount on an itemized receipt, append an
      // adjustment line so sum(items) stays exactly equal to remainingAmount.
      if (!hasReceiptUpdate && remainingAmount > 0 && rawItems.length > 0) {
        const currentSum = rawItems.reduce(
          (sum, it) => sum + Math.round(Number(it.amount || 0)),
          0,
        );
        const diff = remainingAmount - currentSum;
        if (diff !== 0) {
          const kept = rawItems.slice(0, 49);
          const keptSum = kept.reduce(
            (sum, it) => sum + Math.round(Number(it.amount || 0)),
            0,
          );
          const adjAmount = remainingAmount - keptSum;
          const adjLine = {
            name: `Đã tách sang nhóm (${body.content})`.slice(0, 160),
            amount: adjAmount,
          };
          nextReceiptDetails = {
            ...(personal.receipt_details?.merchant
              ? { merchant: personal.receipt_details.merchant }
              : {}),
            ...(personal.receipt_details?.note
              ? { note: personal.receipt_details.note }
              : {}),
            items: [...kept, adjLine],
          };
          hasReceiptUpdate = true;
        }
      }

      const { rows: members } = await c.query<{ user_id: string; full_name: string }>(
        `SELECT gm.user_id, u.full_name
         FROM group_members gm JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = $1`,
        [body.groupId],
      );
      const memberMap = new Map(members.map((m) => [m.user_id, m.full_name]));
      const uniqueSplits = [...new Set(body.splitMemberIds)];
      for (const id of uniqueSplits) {
        if (!memberMap.has(id)) {
          throw new ApiError(400, "INVALID_MEMBER", "Thành viên chia tiền không thuộc nhóm.");
        }
      }

      const mk = body.expenseDate.slice(0, 7);
      await prepareMonthMutation(c, body.groupId, [mk], userId);
      const splitLabel =
        uniqueSplits.length === members.length
          ? "Tất cả"
          : uniqueSplits.map((id) => memberMap.get(id)!).join(" + ").slice(0, 255);
      const shares = splitAmountEvenly(transferAmount, uniqueSplits);

      const { rows: expRows } = await c.query<{ id: string }>(
        `INSERT INTO group_expenses (group_id, expense_date, period, paid_by, content, amount, split_label, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          body.groupId,
          body.expenseDate,
          body.period,
          userId,
          body.content,
          transferAmount,
          splitLabel,
          groupNotes,
        ],
      );
      const groupExpenseId = expRows[0].id;
      await insertSplitsBatch(c, groupExpenseId, uniqueSplits, shares);

      if (remainingAmount === 0) {
        if (personal.sepay_tx_id != null) {
          // Reserve sepay_tx_id so webhook/reconcile will never re-import this paid transaction.
          await c.query(
            "UPDATE transactions SET status = 'cancelled', updated_at = now() WHERE id = $1 AND user_id = $2",
            [txId, userId],
          );
        } else {
          await c.query("DELETE FROM transactions WHERE id = $1 AND user_id = $2", [
            txId,
            userId,
          ]);
        }
      } else if (hasReceiptUpdate) {
        await c.query(
          "UPDATE transactions SET amount = $3, receipt_details = $4::jsonb, updated_at = now() WHERE id = $1 AND user_id = $2",
          [txId, userId, remainingAmount, nextReceiptDetails ? JSON.stringify(nextReceiptDetails) : null],
        );
      } else {
        await c.query(
          "UPDATE transactions SET amount = $3, updated_at = now() WHERE id = $1 AND user_id = $2",
          [txId, userId, remainingAmount],
        );
      }

      await writeAudit(
        c,
        body.groupId,
        userId,
        "CẮT_TỪ_SỔ_CHI",
        groupExpenseId,
        { originalAmount, description: personal.description },
        {
          expenseDate: body.expenseDate,
          period: PERIOD_LABEL[body.period],
          content: body.content,
          amount: transferAmount,
          remainingAmount,
          splitLabel,
          ...(body.idempotencyKey ? { idempotencyKey: body.idempotencyKey } : {}),
        },
        `Cắt ${transferAmount.toLocaleString("vi-VN")}đ từ sổ chi cá nhân (${body.content})`,
      );

      return {
        groupId: body.groupId,
        groupExpenseId,
        transferAmount,
        remainingAmount,
        deletedPersonal: remainingAmount === 0,
      };
    });

    invalidate(userId);
    return ok(result);
  });
}
