import { and, desc, eq, exists, ilike, or, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { db } from "../../config/db.js";
import { passwordResetRequests as requests, users } from "../../db/schema.js";
import { ApiError, idOf, ok, uid } from "../../utils/api.js";
import {
  newPasswordSchema,
  passwordChangeTarget,
  replacePassword,
} from "../auth/passwords.js";

export async function requireAdmin(req: FastifyRequest) {
  const forbidden = new ApiError(
    403,
    "FORBIDDEN",
    "Bạn không có quyền thực hiện thao tác này.",
  );
  try {
    await req.jwtVerify();
  } catch {
    throw forbidden;
  }
  const [user] = await db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, uid(req)));
  if (user?.role !== "admin") throw forbidden;
}

export async function adminRoutes(app: FastifyInstance) {
  app.addHook("onRoute", (route) => {
    route.config = { ...route.config, admin: true };
  });
  app.get("/users", async (req) => {
    const { search } = z
      .strictObject({ search: z.string().trim().max(255).optional() })
      .parse(req.query);
    const pattern = "%" + search + "%";
    const pending = db
      .select({ id: requests.id })
      .from(requests)
      .where(
        and(eq(requests.userId, users.id), eq(requests.status, "pending")),
      );
    return ok(
      await db
        .select({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          createdAt: users.createdAt,
          pendingReset: exists(pending),
        })
        .from(users)
        .where(
          search
            ? or(ilike(users.email, pattern), ilike(users.fullName, pattern))
            : undefined,
        )
        .orderBy(desc(users.createdAt), users.id),
    );
  });
  app.get("/reset-requests", async () =>
    ok(
      await db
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
        .orderBy(requests.status, desc(requests.createdAt), requests.id),
    ),
  );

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
    return ok({ ok: true, userId });
  });
}
