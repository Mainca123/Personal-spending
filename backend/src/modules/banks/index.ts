import type { FastifyInstance } from "fastify";
import { and, eq, asc, desc, getTableColumns } from "drizzle-orm";
import { LRUCache } from "lru-cache";
import { z } from "zod";
import { env } from "../../config/env.js";
import { db } from "../../config/db.js";
import { guardExpenseLinks } from "../../utils/periods.js";
import { userBankAccounts as a, vietnamBanks as b } from "../../db/schema.js";
import {
  ok,
  deleted,
  label,
  patch,
  uid,
  idOf,
  required,
  lockUser,
} from "../../utils/api.js";
const catalog = new LRUCache<string, (typeof b.$inferSelect)[]>({
  max: 1,
  ttl: env.CACHE_BANK_TTL_MS,
});
export function catalogRoute(app: FastifyInstance) {
  app.get("/banks/catalog", async () => {
    let banks = catalog.get("banks");
    if (!banks) {
      banks = await db.select().from(b).orderBy(b.sortOrder);
      catalog.set("banks", banks);
    }
    return ok(banks);
  });
}
const editable = {
  nickname: label(80).nullable(),
  isDefault: z.boolean(),
  sepayEnabled: z.boolean(),
  sepayPrefix: label(20).nullable(),
};
export function bankRoutes(app: FastifyInstance) {
  const path = "/banks/accounts";
  app.get(path, async (req) =>
    ok(
      await db
        .select({ ...getTableColumns(a), bank: b })
        .from(a)
        .innerJoin(b, eq(a.bankCode, b.code))
        .where(eq(a.userId, uid(req)))
        .orderBy(desc(a.isDefault), asc(a.createdAt)),
    ),
  );
  app.post(path, async (req) => {
    const values = z
      .strictObject(editable)
      .partial()
      .extend({
        bankCode: label(20),
        accountNumber: z.string().trim().max(40).default(""),
        accountHolder: z.string().trim().max(120).default(""),
      })
      .parse(req.body);
    const userId = uid(req);
    return db.transaction(async (tx) => {
      await lockUser(tx, userId);
      const bank = required(
        (await tx.select().from(b).where(eq(b.code, values.bankCode)))[0],
      );
      if (values.isDefault)
        await tx
          .update(a)
          .set({ isDefault: false, updatedAt: new Date() })
          .where(and(eq(a.userId, userId), eq(a.isDefault, true)));
      const [account] = await tx
        .insert(a)
        .values({
          ...values,
          sepayPrefix: values.sepayPrefix ?? env.SEPAY_DEFAULT_PREFIX,
          userId,
        })
        .returning();
      return ok({ ...account, bank });
    });
  });
  app.patch(path + "/:id", async (req) => {
    const values = patch(editable).parse(req.body),
      userId = uid(req),
      id = idOf(req);
    return db.transaction(async (tx) => {
      await lockUser(tx, userId);
      if (values.isDefault)
        await tx
          .update(a)
          .set({ isDefault: false, updatedAt: new Date() })
          .where(and(eq(a.userId, userId), eq(a.isDefault, true)));
      const account = required(
        (
          await tx
            .update(a)
            .set({ ...values, updatedAt: new Date() })
            .where(and(eq(a.userId, userId), eq(a.id, id)))
            .returning()
        )[0],
      );
      const [bank] = await tx
        .select()
        .from(b)
        .where(eq(b.code, account.bankCode));
      return ok({ ...account, bank });
    });
  });
  app.delete(path + "/:id", async (req) => {
    await db.transaction(async (tx) => {
      const where = and(eq(a.userId, uid(req)), eq(a.id, idOf(req)));
      required((await tx.select({id:a.id}).from(a).where(where).for("update"))[0]);
      await guardExpenseLinks(tx, uid(req), "bankAccountId", idOf(req));
      await tx.delete(a).where(where);
    });
    return deleted;
  });
}
