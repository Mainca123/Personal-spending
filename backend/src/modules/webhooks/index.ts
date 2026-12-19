import type { FastifyInstance } from "fastify";
import { createHash, timingSafeEqual } from "node:crypto";
import { and, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { findReceipt } from "../transactions/reconcile.js";
import { expenseCutoff, firstOpenMonth } from "../../utils/periods.js";
import { z } from "zod";
import { env } from "../../config/env.js";
import { db } from "../../config/db.js";
import { invalidate } from "../../config/cache.js";
import {
  transactions as t,
  userBankAccounts as a,
  vietnamBanks as b,
} from "../../db/schema.js";
import { ApiError, money, label } from "../../utils/api.js";
const digest = (v: string) => createHash("sha256").update(v).digest();
const expected = digest("Apikey " + env.SEPAY_WEBHOOK_API_KEY);
const normalizeAccountNumber = (value: string) => value.replace(/\s+/g, "").toUpperCase();
const localTimestamp = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2} (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/)
  .refine((v) => z.iso.date().safeParse(v.slice(0, 10)).success);
const payload = z.object({
  id: money,
  gateway: label(80),
  accountNumber: label(40),
  transferType: z.enum(["in", "out"]),
  transferAmount: money,
  transactionDate: localTimestamp,
  referenceCode: z.string().max(80).nullish(),
  content: z.string().max(8192).nullish(),
  description: z.string().max(8192).nullish(),
});
export function webhookRoutes(app: FastifyInstance) {
  app.post(
    "/api/webhooks/sepay",
    {
      onRequest: async (req) => {
        if (!timingSafeEqual(expected, digest(req.headers.authorization ?? "")))
          throw new ApiError(401, "UNAUTHORIZED", "API key không hợp lệ.");
      },
    },
    async (req) => {
      const p = payload.parse(req.body);
      if (p.transferType === "in") return { success: true };
      if (p.transactionDate.slice(0, 7) < firstOpenMonth()) {
        req.log.warn("Ignored bank notification for a locked period");
        return { success: true };
      }
      const owner = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${p.id}::bigint)`);
        if (
          (await tx.select({ id: t.id }).from(t).where(eq(t.sepayTxId, p.id)))
            .length
        )
          return;
        const data = {
          amount: p.transferAmount,
          sepayTxId: p.id,
          sepayReference: p.referenceCode?.trim() || undefined,
          transactionDate: sql`${p.transactionDate}::timestamp AT TIME ZONE ${env.APP_TIMEZONE}`,
          updatedAt: new Date(),
        };
        const codes = [
          ...new Set(
            ((p.content ?? "") + " " + (p.description ?? ""))
              .toUpperCase()
              .match(/\bCT[A-Z0-9]{6,8}\b/g) ?? [],
          ),
        ];
        // Ưu tiên khớp trực tiếp theo mã trackingCode (duy nhất toàn hệ thống) kể cả khi user không nhập STK cá nhân
        if (codes.length) {
          const matches = await tx
            .select({
              id: t.id,
              userId: t.userId,
              accountNumber: a.accountNumber,
            })
            .from(t)
            .leftJoin(a, eq(a.id, t.bankAccountId))
            .where(and(
              or(
                eq(t.status, "pending"),
                and(eq(t.status, "confirmed"), eq(t.amount, p.transferAmount)),
              ),
              isNull(t.sepayTxId),
              gte(t.transactionDate, expenseCutoff()),
              gte(t.createdAt, sql`now() - interval '72 hours'`),
              inArray(
                sql<string>`split_part(${t.trackingCode},' ',-1)`,
                codes,
              ),
            ))
            .limit(2)
            .for("update", { of: t });
          if (matches.length === 1) {
            const match = matches[0];
            const linkedNumber = normalizeAccountNumber(match.accountNumber ?? "");
            if (linkedNumber && linkedNumber !== normalizeAccountNumber(p.accountNumber)) return;
            await tx
              .update(t)
              .set({ ...data, status: "confirmed" })
              .where(and(eq(t.userId, match.userId), eq(t.id, match.id)));
            return match.userId;
          }
        }
        const accounts = await tx
          .select({
            id: a.id,
            userId: a.userId,
            code: b.code,
            shortName: b.shortName,
          })
          .from(a)
          .innerJoin(b, eq(a.bankCode, b.code))
          .where(
            and(eq(a.accountNumber, p.accountNumber), eq(a.sepayEnabled, true)),
          );
        const gateway = p.gateway.toLowerCase();
        const matching = accounts.filter((v) =>
          [v.code, v.shortName].some((s) => s.toLowerCase() === gateway),
        );
        const candidates = matching.length ? matching : accounts;
        if (candidates.length !== 1) return;
        const [bank] = candidates;
        if (data.sepayReference) {
          const qr = await findReceipt(tx, bank.userId, bank.id, data.sepayReference, data.amount, "qr");
          if (qr) {
            await tx.update(t).set(data).where(eq(t.id, qr.id));
            return bank.userId;
          }
        }
        await tx
          .insert(t)
          .values({
            ...data,
            userId: bank.userId,
            bankAccountId: bank.id,
            description: (p.content || p.description || "").slice(0, 500),
            source: "sepay_webhook",
          });
        return bank.userId;
      });
      if (owner) invalidate(owner);
      return { success: true };
    },
  );
}
