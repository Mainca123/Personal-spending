import { and, count, desc, eq, exists, ilike, isNull, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "../../config/db.js";
import { invalidateUser } from "../../config/cache.js";
import {
  passwordResetRequests as requests,
  refreshTokens,
  users,
} from "../../db/schema.js";
import { ApiError, containsLiteral, idOf, ok, required, uid } from "../../utils/api.js";
import {
  newPasswordSchema,
  passwordChangeTarget,
  replacePassword,
} from "../auth/passwords.js";

export async function adminRoutes(app: FastifyInstance) {
  app.addHook("onRoute", (route) => {
    route.config = { ...route.config, admin: true };
  });
  app.get("/users", async (req) => {
    const { search, page, limit } = z
      .strictObject({
        search: z.string().trim().max(255).default(""),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(50).default(15),
      })
      .parse(req.query);
    const filter = search
      ? ilike(users.email, containsLiteral(search))
      : undefined;
    const pending = db
      .select({ id: requests.id })
      .from(requests)
      .where(
        and(eq(requests.userId, users.id), eq(requests.status, "pending")),
      );
    return db.transaction(
      async (tx) => {
        const [{ total }] = await tx
          .select({ total: count() })
          .from(users)
          .where(filter);
        const rows = await tx
          .select({
            id: users.id,
            email: users.email,
            fullName: users.fullName,
            role: users.role,
            isLocked: users.isLocked,
            createdAt: users.createdAt,
            pendingReset: exists(pending).as("pending_reset"),
          })
          .from(users)
          .where(filter)
          .orderBy(({ pendingReset }) => [
            desc(pendingReset),
            desc(users.createdAt),
            users.id,
          ])
          .limit(limit)
          .offset((page - 1) * limit);
        return { ...ok(rows), meta: { page, limit, total } };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  });
  app.patch("/users/:id/lock", async (req) => {
    const userId = idOf(req);
    const { isLocked } = z
      .strictObject({ isLocked: z.boolean() })
      .parse(req.body);
    await db.transaction(async (tx) => {
      const [user] = await tx
        .select({ role: users.role })
        .from(users)
        .where(eq(users.id, userId))
        .for("no key update");
      if (required(user).role === "admin")
        throw new ApiError(
          403,
          "FORBIDDEN",
          "Không thể khóa tài khoản quản trị viên.",
        );
      const now = new Date();
      await tx
        .update(users)
        .set({ isLocked, updatedAt: now })
        .where(eq(users.id, userId));
      if (isLocked)
        await tx
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(
            and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)),
          );
    });
    invalidateUser(userId);
    return ok({ ok: true, userId, isLocked });
  });
  app.get("/reset-requests", async (req) => {
    const { page, limit } = z.strictObject({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
    }).parse(req.query);
    return db.transaction(async (tx) => {
      const [{ total }] = await tx.select({ total: count() }).from(requests);
      const rows = await tx
        .select({
          id: requests.id,
          userId: requests.userId,
          email: requests.email,
          fullName: users.fullName,
          note: requests.note,
          status: requests.status,
          createdAt: requests.createdAt,
          resolvedAt: requests.resolvedAt,
        })
        .from(requests)
        .leftJoin(users, eq(requests.userId, users.id))
        .orderBy(requests.status, desc(requests.createdAt), requests.id)
        .limit(limit)
        .offset((page - 1) * limit);
      return { ...ok(rows), meta: { page, limit, total } };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
  });

  app.post("/users/:id/reset-password", async (req) => {
    const userId = idOf(req);
    await db.transaction(async (tx) => {
      await passwordChangeTarget(tx, userId);
      const { newPassword } = z
        .strictObject({ newPassword: newPasswordSchema })
        .parse(req.body);
      await replacePassword(tx, userId, newPassword);
      await tx
        .update(requests)
        .set({
          status: "resolved",
          resolvedBy: uid(req),
          resolvedAt: sql`now()`,
        })
        .where(
          and(eq(requests.userId, userId), eq(requests.status, "pending")),
        );
    });
    invalidateUser(userId);
    return ok({ ok: true, userId });
  });
}
