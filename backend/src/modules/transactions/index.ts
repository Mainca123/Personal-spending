import type { FastifyInstance, FastifyRequest } from "fastify";
import { randomBytes } from "node:crypto";
import { and, eq, desc, ilike, count, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../config/db.js";
import { env } from "../../config/env.js";
import { invalidate } from "../../config/cache.js";
import { transactions as t } from "../../db/schema.js";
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
  transactionDate: z.iso
    .datetime({ offset: true })
    .transform((v) => new Date(v)),
};
const owner = (r: FastifyRequest) =>
  and(eq(t.userId, uid(r)), eq(t.id, idOf(r)));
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
      q.status ? eq(t.status, q.status) : undefined,
      q.search ? ilike(t.description, containsLiteral(q.search)) : undefined,
      q.month
        ? sql`${t.transactionDate} >= (${q.month + "-01"}::timestamp AT TIME ZONE ${env.APP_TIMEZONE})
      AND ${t.transactionDate} < ((${q.month + "-01"}::date + interval '1 month') AT TIME ZONE ${env.APP_TIMEZONE})`
        : undefined,
    );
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
        : db.select({ total: count() }).from(t).where(where),
    ]);
    if (!counts) return ok(rows);
    return {
      ...ok(rows),
      meta: { page: q.page, limit: q.limit, total: counts[0].total },
    };
  });
  app.get(path + "/:id", async (req) =>
    ok(required((await db.select().from(t).where(owner(req)))[0])),
  );
  app.post(path, async (req) => {
    const values = z
      .strictObject({
        ...fields,
        bankAccountId: fields.bankAccountId.optional(),
        direction: direction.optional(),
        transactionDate: fields.transactionDate.optional(),
      })
      .parse(req.body);
    const row = await db.transaction(async (tx) => {
      await checkLinks(tx, uid(req), values);
      return (
        await tx
          .insert(t)
          .values({ ...values, userId: uid(req), source: "manual" })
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
        amount: z.number().int().nonnegative().optional(),
        originalDescription: z.string().max(500).optional(),
        recipientBankBin: z.string().regex(/^\d{6}$/),
        recipientAccount: label(40),
        recipientName: label(120).optional(),
      })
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
            description: trackingCode ?? q.originalDescription ?? "",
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
      finalDescription: transaction.description,
      trackingCode: transaction.trackingCode,
      willAutoConfirmBySePay: !!transaction.trackingCode,
    });
  });
  app.patch(path + "/:id", async (req) => {
    const values = patch({ ...fields, direction }).parse(req.body);
    const row = await db.transaction(async (tx) => {
      await checkLinks(tx, uid(req), values);
      return required(
        (
          await tx
            .update(t)
            .set({ ...values, updatedAt: new Date() })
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
      const values =
        action === "confirm"
          ? z
              .strictObject({
                amount: money,
                categoryId: z.uuid().optional(),
                description: fields.description.optional(),
              })
              .parse(req.body)
          : {};
      const row = await db.transaction(async (tx) => {
        const current = required(
          (
            await tx
              .select({ status: t.status })
              .from(t)
              .where(owner(req))
              .for("update")
          )[0],
        );
        if (current.status !== "pending")
          throw new ApiError(
            409,
            "TRANSACTION_NOT_PENDING",
            "Giao dịch đã được xử lý.",
          );
        await checkLinks(tx, uid(req), values);
        return (
          await tx
            .update(t)
            .set({
              ...values,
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
    required((await db.delete(t).where(owner(req)).returning({ id: t.id }))[0]);
    invalidate(uid(req));
    return deleted;
  });
}
