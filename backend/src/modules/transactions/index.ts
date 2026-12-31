import type { FastifyInstance, FastifyRequest } from "fastify";
import { randomBytes } from "node:crypto";
import { and, eq, ne, or, desc, ilike, count, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../config/db.js";
import { env } from "../../config/env.js";
import { invalidate } from "../../config/cache.js";
import { transactions as t } from "../../db/schema.js";
import { findReceipt } from "./reconcile.js";
import {
  normalizeReceiptDetails,
  receiptDetailsSchema,
  scanReceiptImage,
} from "./receipt.js";
import { requireOpenPeriod } from "../../utils/periods.js";
import type { Tx } from "../../config/db.js";
import {
  ok,
  deleted,
  patch,
  uid,
  idOf,
  required,
  checkLinks,
  containsLiteral,
  money,
  month,
  label,
  ApiError,
} from "../../utils/api.js";
const direction = z.enum(["out", "in"]);
const fields = {
  amount: money,
  categoryId: z.uuid().nullable(),
  bankAccountId: z.uuid().nullable(),
  description: z.string().max(500),
  receiptDetails: receiptDetailsSchema.nullable().optional(),
  transactionDate: z.iso
    .datetime({ offset: true })
    .transform((v) => new Date(v)),
};
const owner = (r: FastifyRequest) =>
  and(eq(t.userId, uid(r)), eq(t.id, idOf(r)));
async function editableExpense(tx: Tx, req: FastifyRequest) {
  const current = required(
    (
      await tx
        .select({
          transactionDate: t.transactionDate,
          status: t.status,
          bankAccountId: t.bankAccountId,
        })
        .from(t)
        .where(owner(req))
        .for("update")
    )[0],
  );
  requireOpenPeriod(current.transactionDate);
  return current;
}
const confirmation = z.strictObject({
  amount: money,
  categoryId: z.uuid().nullable().optional(),
  description: label(500).optional(),
  referenceCode: label(80).optional(),
});
export function transactionRoutes(app: FastifyInstance) {
  const path = "/transactions";
  app.get(path, async (req) => {
    const q = z
      .strictObject({
        month: month.optional(),
        categoryId: z.uuid().optional(),
        direction: direction.optional(),
        status: z.enum(["pending", "confirmed", "cancelled"]).optional(),
        search: z.string().max(500).optional(),
        includeTotal: z.enum(["true", "false"]).default("true"),
        page: z.coerce.number().int().min(1).max(100000000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
      })
      .parse(req.query);
    const where = and(
      eq(t.userId, uid(req)),
      q.categoryId ? eq(t.categoryId, q.categoryId) : undefined,
      q.direction ? eq(t.direction, q.direction) : undefined,
      q.status ? eq(t.status, q.status) : ne(t.status, "cancelled"),
      q.search
        ? or(
            ilike(t.description, containsLiteral(q.search)),
            ilike(t.sepayReference, containsLiteral(q.search)),
            ilike(
              sql`coalesce(${t.receiptDetails}::text, '')`,
              containsLiteral(q.search),
            ),
          )
        : undefined,
      q.month
        ? sql`${t.transactionDate} >= (${q.month + "-01"}::timestamp AT TIME ZONE ${env.APP_TIMEZONE})
      AND ${t.transactionDate} < ((${q.month + "-01"}::date + interval '1 month') AT TIME ZONE ${env.APP_TIMEZONE})`
        : undefined,
    );
    // Group the existing count query, before LIMIT/OFFSET. A day's expenses
    // may span several pages, and pending rows count for pagination only.
    const ledger = q.direction === "out" && !!q.month;
    const [rows, counts] = await Promise.all([
      db
        .select()
        .from(t)
        .where(where)
        .orderBy(desc(t.transactionDate), desc(t.id))
        .limit(q.limit)
        .offset((q.page - 1) * q.limit),
      q.includeTotal === "false"
        ? null
        : ledger
          ? db
              .select({
                day: sql<string>`to_char(${t.transactionDate} AT TIME ZONE ${env.APP_TIMEZONE},'YYYY-MM-DD')`,
                total: count(),
                spent:
                  sql`coalesce(sum(${t.amount}) filter(where ${t.status}='confirmed'),0)`.mapWith(
                    Number,
                  ),
              })
              .from(t)
              .where(where)
              .groupBy(sql`1`)
          : db.select({ total: count() }).from(t).where(where),
    ]);
    if (!counts) return ok(rows);
    return {
      ...ok(rows),
      meta: {
        page: q.page,
        limit: q.limit,
        total: counts.reduce((n, row) => n + row.total, 0),
        ...(ledger && {
          dailyTotals: Object.fromEntries(
            counts.flatMap((row) =>
              "day" in row && "spent" in row ? [[row.day, row.spent]] : [],
            ),
          ),
        }),
      },
    };
  });
  app.get(path + "/:id", async (req) =>
    ok(required((await db.select().from(t).where(owner(req)))[0])),
  );
  app.post(
    path + "/scan-receipt",
    { bodyLimit: 1_500_000 },
    async (req) => {
      const { image } = z
        .strictObject({
          image: z.string().min(30).max(1_450_000),
        })
        .parse(req.body);
      return ok(await scanReceiptImage(uid(req), image));
    },
  );
  app.post(path, async (req) => {
    const values = z
      .strictObject({
        ...fields,
        bankAccountId: fields.bankAccountId.optional(),
        direction: direction.optional(),
        source: z.enum(["manual", "receipt_scan"]).optional(),
        transactionDate: fields.transactionDate.optional(),
      })
      .parse(req.body);
    requireOpenPeriod(values.transactionDate);
    const { source, receiptDetails, ...rest } = values;
    const normalizedDetails = normalizeReceiptDetails(receiptDetails);
    const row = await db.transaction(async (tx) => {
      await checkLinks(tx, uid(req), rest);
      return (
        await tx
          .insert(t)
          .values({
            ...rest,
            receiptDetails: normalizedDetails,
            userId: uid(req),
            source: source ?? "manual",
          })
          .returning()
      )[0];
    });
    invalidate(uid(req));
    return ok(row);
  });
  app.post(path + "/qr-init", async (req) => {
    const q = z
      .strictObject({
        bankAccountId: z.uuid(),
        categoryId: z.uuid(),
        qrType: z.enum(["static", "dynamic"]),
        modifiable: z.boolean(),
        amount: money.optional(),
        description: label(500),
        originalDescription: z.string().max(500).optional(),
        recipientBankBin: z.string().regex(/^\d{6}$/),
        recipientAccount: label(40),
        recipientName: label(120).optional(),
      })
      .refine(
        (v) =>
          v.amount !== undefined ||
          (v.qrType === "static" &&
            v.modifiable &&
            !v.originalDescription?.trim()),
        { path: ["amount"], message: "Cần số tiền cho mã QR cố định." },
      )
      .parse(req.body);
    const transaction = await db.transaction(async (tx) => {
      const bank = required(await checkLinks(tx, uid(req), q));
      const track =
        q.qrType === "static" &&
        q.modifiable &&
        !q.originalDescription?.trim() &&
        bank.sepayEnabled;
      for (let attempt = 0; attempt < 5; attempt++) {
        const trackingCode = track
          ? (bank.sepayPrefix || env.SEPAY_DEFAULT_PREFIX) +
            " CT" +
            randomBytes(4).toString("hex").toUpperCase()
          : null;
        const [row] = await tx
          .insert(t)
          .values({
            userId: uid(req),
            categoryId: q.categoryId,
            bankAccountId: bank.id,
            recipientBankBin: q.recipientBankBin,
            recipientAccount: q.recipientAccount,
            recipientName: q.recipientName,
            trackingCode,
            description: q.description,
            amount: q.amount ?? 0,
            source: "qr_" + q.qrType,
            status: "pending",
          })
          .onConflictDoNothing({ target: t.trackingCode })
          .returning();
        if (row) return row;
      }
      throw new ApiError(503, "TRACKING_CODE_UNAVAILABLE", "Vui lòng thử lại.");
    });
    invalidate(uid(req));
    return ok({
      transaction,
      finalDescription: transaction.trackingCode ?? q.originalDescription ?? "",
      trackingCode: transaction.trackingCode,
      willAutoConfirmBySePay: !!transaction.trackingCode,
    });
  });
  app.patch(path + "/:id", async (req) => {
    const values = patch({ ...fields, direction }).parse(req.body);
    const normalizedValues =
      "receiptDetails" in values
        ? {
            ...values,
            receiptDetails: normalizeReceiptDetails(values.receiptDetails),
          }
        : values;
    const row = await db.transaction(async (tx) => {
      await editableExpense(tx, req);
      requireOpenPeriod(normalizedValues.transactionDate);
      await checkLinks(tx, uid(req), normalizedValues);
      return required(
        (
          await tx
            .update(t)
            .set({ ...normalizedValues, updatedAt: new Date() })
            .where(owner(req))
            .returning()
        )[0],
      );
    });
    invalidate(uid(req));
    return ok(row);
  });
  for (const action of ["confirm", "cancel"] as const) {
    app.patch(path + "/:id/" + action, async (req) => {
      const values: Partial<z.infer<typeof confirmation>> =
        action === "confirm" ? confirmation.parse(req.body) : {};
      const row = await db.transaction(async (tx) => {
        const current = await editableExpense(tx, req);
        if (current.status !== "pending")
          throw new ApiError(
            409,
            "TRANSACTION_NOT_PENDING",
            "Giao dịch đã được xử lý.",
          );
        const { referenceCode, ...changes } = values;
        await checkLinks(tx, uid(req), changes);
        const imported =
          referenceCode && current.bankAccountId && changes.amount
            ? await findReceipt(
                tx,
                uid(req),
                current.bankAccountId,
                referenceCode,
                changes.amount,
                "import",
              )
            : undefined;
        if (imported) {
          // Keep the original QR id and note. Retire the imported duplicate
          // in the same transaction that transfers its unique webhook id.
          await tx
            .update(t)
            .set({
              status: "cancelled",
              sepayTxId: null,
              updatedAt: new Date(),
            })
            .where(eq(t.id, imported.id));
        }
        return (
          await tx
            .update(t)
            .set({
              ...changes,
              sepayReference: referenceCode,
              sepayTxId: imported?.sepayTxId,
              transactionDate: imported?.transactionDate,
              status: action === "confirm" ? "confirmed" : "cancelled",
              updatedAt: new Date(),
            })
            .where(owner(req))
            .returning()
        )[0];
      });
      invalidate(uid(req));
      return ok(row);
    });
  }
  app.delete(path + "/:id", async (req) => {
    await db.transaction(async (tx) => {
      await editableExpense(tx, req);
      await tx.delete(t).where(owner(req));
    });
    invalidate(uid(req));
    return deleted;
  });
}
