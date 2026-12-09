import type { FastifyRequest } from "fastify";
import { and, eq, exists } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "../config/db.js";
import { env } from "../config/env.js";
import { categories, userBankAccounts, users } from "../db/schema.js";
export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function required<T>(row: T | undefined): T {
  if (!row) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy tài nguyên.");
  return row;
}
export const ok = <T>(data: T) => ({ success: true, data });
export const deleted = ok({ deleted: true });
export const containsLiteral = (value: string) =>
  "%" + value.replace(/[\\%_]/g, "\\$&") + "%";
export const idOf = (req: FastifyRequest) =>
  z.strictObject({ id: z.uuid() }).parse(req.params).id;
export const uid = (req: FastifyRequest) => req.user.id;
export const money = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const month = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);
export const day = z.iso.date();
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: env.APP_TIMEZONE }).format(
    new Date(),
  );
export const queryMonth = (req: FastifyRequest) =>
  z.strictObject({ month: month.optional() }).parse(req.query).month ??
  today().slice(0, 7);
export const label = (max: number) => z.string().trim().min(1).max(max);
export function patch<T extends z.ZodRawShape>(shape: T) {
  return z
    .strictObject(shape)
    .partial()
    .refine((v) => Object.keys(v).length > 0, "Empty update");
}
export async function lockUser(tx: Tx, userId: string) {
  required(
    (
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .for("update")
    )[0],
  );
}
export async function checkLinks(
  tx: Tx,
  userId: string,
  links: { categoryId?: string | null; bankAccountId?: string | null },
) {
  const category = links.categoryId
    ? tx.select({ id: categories.id }).from(categories)
        .where(and(eq(categories.id, links.categoryId), eq(categories.userId, userId)))
        .for("key share")
    : undefined;
  if (links.bankAccountId) {
    const [bank] = await tx.select().from(userBankAccounts)
      .where(and(
        eq(userBankAccounts.id, links.bankAccountId),
        eq(userBankAccounts.userId, userId),
        category && exists(category),
      ))
      .for("key share");
    return required(bank);
  }
  if (category) required((await category)[0]);
}
