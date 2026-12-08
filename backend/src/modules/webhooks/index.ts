import type { FastifyInstance } from "fastify";
import { createHash, timingSafeEqual } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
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
      const owner = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${p.id}::bigint)`);
        if (
          (await tx.select({ id: t.id }).from(t).where(eq(t.sepayTxId, p.id)))
            .length
        )
          return;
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
        if (!candidates.length) return;
        const data = {
          amount: p.transferAmount,
          sepayTxId: p.id,
          sepayReference: p.referenceCode,
          transactionDate: sql`${p.transactionDate}::timestamp AT TIME ZONE ${env.APP_TIMEZONE}`,
          updatedAt: new Date(),
        };
        if (p.transferType === "in") {
          if (candidates.length !== 1) return;
          const [bank] = candidates;
          await tx.insert(t).values({
            ...data,
            userId: bank.userId,
            bankAccountId: bank.id,
            direction: "in",
            description: (p.content || p.description || "").slice(0, 500),
            source: "sepay_webhook",
          });
          return bank.userId;
        }
        const codes = [
          ...new Set(
            ((p.content ?? "") + " " + (p.description ?? ""))
              .toUpperCase()
              .match(/\bCT[A-Z0-9]{4,8}\b/g) ?? [],
          ),
        ];
        if (codes.length) {
          const matches = await tx
            .select({
              id: t.id,
              userId: t.userId,
              status: t.status,
              sepayTxId: t.sepayTxId,
            })
            .from(t)
            .where(
              and(
                inArray(
                  t.bankAccountId,
                  candidates.map((v) => v.id),
                ),
                inArray(
                  sql<string>`split_part(${t.trackingCode},' ',-1)`,
                  codes,
                ),
              ),
            )
            .limit(2)
            .for("update");
          if (matches.length > 1) return;
          const match = matches[0];
          if (
            match &&
            match.status !== "cancelled" &&
            match.sepayTxId === null
          ) {
            await tx
              .update(t)
              .set({ ...data, status: "confirmed" })
              .where(and(eq(t.userId, match.userId), eq(t.id, match.id)));
            return match.userId;
          }
        }
        if (candidates.length !== 1) return;
        const [bank] = candidates;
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
