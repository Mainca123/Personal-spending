import { and, eq, gte, inArray, isNull, isNotNull, sql } from "drizzle-orm";
import type { Tx } from "../../config/db.js";
import { expenseCutoff } from "../../utils/periods.js";
import { transactions as t } from "../../db/schema.js";

// A fixed payment memo cannot carry our tracking code. Only pair receipts
// with an exact bank reference, never on the amount or the user's note alone.
export async function findReceipt(
  tx: Tx,
  userId: string,
  bankId: string,
  reference: string,
  amount: number,
  target: "import" | "qr",
) {
  // A manual confirmation and an untracked webhook can arrive in either order.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${bankId}), hashtext(${reference}))`,
  );
  const rows = await tx
    .select({
      id: t.id,
      sepayTxId: t.sepayTxId,
      transactionDate: t.transactionDate,
    })
    .from(t)
    .where(
      and(
        eq(t.userId, userId),
        gte(t.transactionDate, expenseCutoff()),
        eq(t.bankAccountId, bankId),
        eq(t.sepayReference, reference),
        eq(t.amount, amount),
        eq(t.direction, "out"),
        eq(t.status, "confirmed"),
        gte(t.createdAt, sql`now() - interval '72 hours'`),
        target === "import"
          ? and(eq(t.source, "sepay_webhook"), isNotNull(t.sepayTxId))
          : and(
              inArray(t.source, ["qr_static", "qr_dynamic"]),
              isNull(t.sepayTxId),
            ),
      ),
    )
    .limit(2)
    .for("update");
  return rows.length === 1 ? rows[0] : undefined;
}
