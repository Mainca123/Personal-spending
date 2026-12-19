import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../config/db.js";
import { categories as c } from "../../db/schema.js";
import { guardExpenseLinks } from "../../utils/periods.js";
import { invalidate } from "../../config/cache.js";
import {
  ok,
  deleted,
  label,
  patch,
  uid,
  idOf,
  required,
} from "../../utils/api.js";
const fields = { name: label(60), icon: label(40), color: label(20) };
export function categoryRoutes(app: FastifyInstance) {
  app.get("/categories", async (req) =>
    ok(
      await db
        .select()
        .from(c)
        .where(eq(c.userId, uid(req)))
        .orderBy(c.sortOrder, c.createdAt, c.id),
    ),
  );
  app.post("/categories", async (req) => {
    const [row] = await db
      .insert(c)
      .values({ ...z.strictObject(fields).parse(req.body), userId: uid(req) })
      .returning();
    invalidate(uid(req));
    return ok(row);
  });
  app.patch("/categories/:id", async (req) => {
    const row = required(
      (
        await db
          .update(c)
          .set(patch(fields).parse(req.body))
          .where(and(eq(c.userId, uid(req)), eq(c.id, idOf(req))))
          .returning()
      )[0],
    );
    invalidate(uid(req));
    return ok(row);
  });
  app.delete("/categories/:id", async (req) => {
    await db.transaction(async (tx) => {
      const where = and(eq(c.userId, uid(req)), eq(c.id, idOf(req)));
      required((await tx.select({id:c.id}).from(c).where(where).for("update"))[0]);
      await guardExpenseLinks(tx, uid(req), "categoryId", idOf(req));
      await tx.delete(c).where(where);
    });
    invalidate(uid(req));
    return deleted;
  });
}
