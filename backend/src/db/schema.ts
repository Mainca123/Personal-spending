import { sql } from "drizzle-orm";
import {
  pgTable,
  jsonb,
  time,
  uuid,
  varchar,
  char,
  text,
  timestamp,
  date,
  smallint,
  integer,
  bigint,
  boolean,
  unique,
  index,
  uniqueIndex,
  primaryKey,
  check,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 255 }).notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    tokenVersion: integer("token_version").notNull().default(1),
    passwordHash: text("password_hash").notNull(),
    fullName: varchar("full_name", { length: 120 }).notNull(),
    nameChangedAt: timestamp("name_changed_at", { withTimezone: true }),
    googleSub: varchar("google_sub", { length: 128 }),
    handle: varchar("handle", { length: 64 }),
    avatarUrl: text("avatar_url"),
    role: varchar("role", { length: 20, enum: ["user", "admin"] })
      .notNull()
      .default("user"),
    isLocked: boolean("is_locked").notNull().default(false),
    dashboardRevision: bigint("dashboard_revision", { mode: "bigint" })
      .notNull()
      .default(0n),
    timezone: varchar("timezone", { length: 64 })
      .notNull()
      .default("Asia/Ho_Chi_Minh"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [check("users_role_check", sql`${t.role} IN ('user', 'admin')`)],
);

export const publicUser = {
  id: users.id,
  email: users.email,
  fullName: users.fullName,
  nameChangedAt: users.nameChangedAt,
  handle: users.handle,
  avatarUrl: users.avatarUrl,
  timezone: users.timezone,
  role: users.role,
};

export const passwordResetRequests = pgTable(
  "password_reset_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    email: varchar("email", { length: 255 }).notNull(),
    note: varchar("note", { length: 300 }).default(""),
    status: varchar("status", { length: 20, enum: ["pending", "resolved"] })
      .notNull()
      .default("pending"),
    resolvedBy: uuid("resolved_by").references(() => users.id, {
      onDelete: "set null",
    }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "password_reset_requests_status_check",
      sql`${t.status} IN ('pending', 'resolved')`,
    ),
    index("idx_password_reset_status_created").on(t.status, t.createdAt.desc()),
    uniqueIndex("uq_password_reset_pending_user")
      .on(t.userId)
      .where(sql`status = 'pending'`),
  ],
);

export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: char("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("idx_refresh_tokens_user").on(t.userId)],
);

export const vietnamBanks = pgTable("vietnam_banks", {
  code: varchar("code", { length: 20 }).primaryKey(),
  bin: varchar("bin", { length: 10 }).notNull().unique(),
  shortName: varchar("short_name", { length: 50 }).notNull(),
  fullName: varchar("full_name", { length: 150 }).notNull(),
  appId: varchar("app_id", { length: 30 }).notNull(),
  logoUrl: text("logo_url"),
  requiresSevqr: boolean("requires_sevqr").notNull().default(false),
  supportsSepayOut: boolean("supports_sepay_out").notNull().default(false),
  isPopular: boolean("is_popular").notNull().default(true),
  sortOrder: smallint("sort_order").notNull().default(100),
});

export const userBankAccounts = pgTable(
  "user_bank_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bankCode: varchar("bank_code", { length: 20 })
      .notNull()
      .references(() => vietnamBanks.code),
    accountNumber: varchar("account_number", { length: 40 })
      .notNull()
      .default(""),
    accountHolder: varchar("account_holder", { length: 120 })
      .notNull()
      .default(""),
    nickname: varchar("nickname", { length: 80 }),
    isDefault: boolean("is_default").notNull().default(false),
    sepayEnabled: boolean("sepay_enabled").notNull().default(false),
    sepayPrefix: varchar("sepay_prefix", { length: 20 }).default("SEVQR"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.userId, t.bankCode, t.accountNumber),
    index("idx_user_banks_user").on(t.userId),
  ],
);

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 60 }).notNull(),
    icon: varchar("icon", { length: 40 }).notNull().default("tag"),
    color: varchar("color", { length: 20 }).notNull().default("#3B82F6"),
    isDefault: boolean("is_default").notNull().default(false),
    sortOrder: smallint("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.userId, t.name),
    index("idx_categories_user").on(t.userId, t.sortOrder),
  ],
);

export const budgets = pgTable(
  "budgets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    month: char("month", { length: 7 }).notNull(),
    categoryId: uuid("category_id").references(() => categories.id, {
      onDelete: "cascade",
    }),
    amountLimit: bigint("amount_limit", { mode: "number" }).notNull(),
    budgetType: varchar("budget_type", { length: 10, enum: ["max", "min"] })
      .notNull()
      .default("max"),
    warnThreshold: smallint("warn_threshold").notNull().default(80),
    autoRenew: boolean("auto_renew").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("budgets_amount_limit_check", sql`amount_limit > 0`),
    check("budgets_budget_type_check", sql`${t.budgetType} IN ('max', 'min')`),
    check(
      "budgets_warn_threshold_check",
      sql`warn_threshold BETWEEN 1 AND 100`,
    ),
    uniqueIndex("uq_budgets_monthly_total")
      .on(t.userId, t.month)
      .where(sql`category_id IS NULL`),
    uniqueIndex("uq_budgets_monthly_category")
      .on(t.userId, t.month, t.categoryId)
      .where(sql`category_id IS NOT NULL`),
    index("idx_budgets_user_month").on(t.userId, t.month),
  ],
);

export const budgetMonths = pgTable(
  "budget_months",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    month: char("month", { length: 7 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.month] })],
);

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id").references(() => categories.id, {
      onDelete: "set null",
    }),
    bankAccountId: uuid("bank_account_id").references(
      () => userBankAccounts.id,
      { onDelete: "set null" },
    ),
    direction: varchar("direction", { length: 10 }).notNull().default("out"),
    amount: bigint("amount", { mode: "number" }).notNull(),
    description: varchar("description", { length: 500 }).notNull().default(""),
    receiptDetails: jsonb("receipt_details").$type<{
      merchant?: string;
      items: Array<{ name: string; quantity?: number; amount: number }>;
      note?: string;
    } | null>(),
    recipientBankBin: varchar("recipient_bank_bin", { length: 10 }),
    recipientAccount: varchar("recipient_account", { length: 40 }),
    recipientName: varchar("recipient_name", { length: 120 }),
    source: varchar("source", { length: 20 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("confirmed"),
    trackingCode: varchar("tracking_code", { length: 40 }).unique(),
    sepayTxId: bigint("sepay_tx_id", { mode: "number" }).unique(),
    sepayReference: varchar("sepay_reference", { length: 80 }),
    transactionDate: timestamp("transaction_date", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("transactions_direction_check", sql`direction IN ('out', 'in')`),
    check("transactions_amount_check", sql`amount >= 0`),
    check(
      "transactions_source_check",
      sql`source IN ('manual', 'receipt_scan', 'qr_static', 'qr_dynamic', 'sepay_webhook')`,
    ),
    check(
      "transactions_status_check",
      sql`status IN ('pending', 'confirmed', 'cancelled')`,
    ),
    index("idx_tx_user_date").on(t.userId, t.transactionDate.desc()),
    index("idx_tx_user_status_date").on(
      t.userId,
      t.status,
      t.transactionDate.desc(),
    ),
    index("idx_tx_user_cat_date").on(
      t.userId,
      t.categoryId,
      t.transactionDate.desc(),
    ),
    index("idx_tx_pending_tracking")
      .on(t.trackingCode)
      .where(sql`status = 'pending'`),
  ],
);

export const goals = pgTable(
  "goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => goals.id, {
      onDelete: "set null",
    }),
    scope: varchar("scope", { length: 15 }).notNull(),
    periodKey: varchar("period_key", { length: 10 }),
    title: varchar("title", { length: 200 }).notNull(),
    note: varchar("note", { length: 500 }),
    isCompleted: boolean("is_completed").notNull().default(false),
    completionPercent: smallint("completion_percent").notNull().default(0),
    incompleteReason: varchar("incomplete_reason", { length: 500 }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    priority: smallint("priority").notNull().default(2),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("goals_scope_check", sql`scope IN ('long_term', 'monthly', 'daily')`),
    check("goals_priority_check", sql`priority BETWEEN 1 AND 3`),
    check("goals_progress_check", sql`completion_percent BETWEEN 0 AND 100
      AND is_completed = (completion_percent = 100)
      AND (completion_percent = 0 OR incomplete_reason IS NOT NULL OR is_completed)
      AND (NOT is_completed OR incomplete_reason IS NULL)`),
    index("idx_goals_user_scope_period").on(t.userId, t.scope, t.periodKey),
    index("idx_goals_parent_user").on(t.parentId, t.userId).where(sql`${t.parentId} is not null`),
  ],
);

export const dailyReflections = pgTable(
  "daily_reflections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    logDate: date("log_date").notNull(),
    type: varchar("type", { length: 10 }).notNull(),
    content: varchar("content", { length: 300 }).notNull(),
    improvementPlan: varchar("improvement_plan", { length: 300 }),
    pointsAwarded: smallint("points_awarded").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("daily_reflections_type_check", sql`type IN ('good', 'bad')`),
    index("idx_reflections_user_date_type").on(
      t.userId,
      t.logDate.desc(),
      t.type,
    ),
  ],
);

export const userReflectionStats = pgTable("user_reflection_stats", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  totalPoints: integer("total_points").notNull().default(0),
  currentStreak: integer("current_streak").notNull().default(0),
  longestStreak: integer("longest_streak").notNull().default(0),
  lastQualifiedDate: date("last_qualified_date"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const aiUsage = pgTable("ai_usage", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  usageDay: date("usage_day").notNull(),
  used: smallint("used").notNull().default(0),
  lease: uuid("lease"),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
}, (t) => [check("ai_usage_used_check", sql`${t.used} between 0 and 5`)]);
export const aiReports = pgTable("ai_reports", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  subject: text("subject").notNull(),
  fingerprint: text("fingerprint").notNull(),
  result: jsonb("result").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.subject] })]);
export const goalReviews = pgTable("goal_reviews", {
  goalId: uuid("goal_id").primaryKey().references(() => goals.id, { onDelete: "cascade" }),
  fingerprint: text("fingerprint").notNull(),
  result: jsonb("result").notNull(),
});
export const reminderSettings = pgTable("reminder_settings", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  sendTime: time("send_time").notNull().default("20:00"),
  frequency: text("frequency").notNull().default("weekly"),
  verifiedAddress: text("verified_address"),
  codeHash: text("code_hash"),
  requestedAt: timestamp("requested_at", { withTimezone: true }),
  attempts: smallint("attempts").notNull().default(0),
  changedAt: timestamp("changed_at", { withTimezone: true }).defaultNow().notNull(),
  lastDay: date("last_day"),
  nextAttempt: timestamp("next_attempt", { withTimezone: true }),
  deliveryKey: text("delivery_key"),
  deliveryBody: text("delivery_body"),
}, (t) => [
  check("reminder_settings_frequency_check", sql`frequency IN ('off','daily','weekly','monthly')`),
  index("reminder_due").on(t.sendTime).where(sql`enabled`),
]);
