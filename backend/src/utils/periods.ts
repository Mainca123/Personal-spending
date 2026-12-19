import { and, eq, lt, sql } from "drizzle-orm";
import { env } from "../config/env.js";
import { transactions as t } from "../db/schema.js";
import type { Tx } from "../config/db.js";
import { ApiError, today } from "./api.js";

export function firstOpenMonth(date = today()) {
  const start = new Date(date.slice(0, 7) + "-01T00:00:00Z");
  start.setUTCMonth(start.getUTCMonth() - 1);
  return start.toISOString().slice(0, 7);
}
const localDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: env.APP_TIMEZONE,
});
export function requireOpenPeriod(period?: string | Date | null) {
  const key = period instanceof Date ? localDate.format(period) : period;
  if (key && key.slice(0, 7) < firstOpenMonth())
    throw new ApiError(
      403,
      "PERIOD_LOCKED",
      "Kỳ này đã khóa. Chỉ được xem dữ liệu.",
    );
}
export function requireToday(date: string) {
  if (date !== today())
    throw new ApiError(
      403,
      "JOURNAL_LOCKED",
      "Chỉ có thể ghi và chỉnh sửa nhật ký hôm nay.",
    );
}
export function expenseCutoff() {
  return sql`(${firstOpenMonth() + "-01"}::timestamp AT TIME ZONE ${env.APP_TIMEZONE})`;
}
// Deleting the linked record would otherwise null its foreign keys on old expenses.
export async function guardExpenseLinks(
  tx: Tx,
  user: string,
  key: "bankAccountId" | "categoryId",
  id: string,
) {
  const [locked] = await tx
    .select({ id: t.id })
    .from(t)
    .where(
      and(
        eq(t.userId, user),
        eq(t[key], id),
        lt(t.transactionDate, expenseCutoff()),
      ),
    )
    .limit(1);
  if (locked)
    throw new ApiError(
      403,
      "PERIOD_LOCKED",
      "Không thể xóa vì có khoản chi thuộc kỳ đã khóa.",
    );
}
