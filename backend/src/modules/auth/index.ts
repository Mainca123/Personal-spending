import { randomBytes, createHash, createHmac } from "node:crypto";
import argon2 from "argon2";
import { and, eq, isNull, gt } from "drizzle-orm";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { db, type Tx } from "../../config/db.js";
import { env } from "../../config/env.js";
import {
  users,
  categories,
  refreshTokens,
  userReflectionStats,
} from "../../db/schema.js";
import { ApiError, ok, label } from "../../utils/api.js";

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: { id: string };
    user: { id: string };
  }
}
const credentials = {
  email: z
    .email()
    .max(255)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(256),
};
const defaults = [
  "Ăn uống",
  "Di chuyển",
  "Mua sắm",
  "Hóa đơn & Nhà cửa",
  "Sức khỏe",
  "Học tập",
  "Giải trí",
  "Khác",
];
export const publicUser = {
  id: users.id,
  email: users.email,
  fullName: users.fullName,
  timezone: users.timezone,
};
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const cookie = {
  path: "/api/v1/auth",
  httpOnly: true,
  secure: env.NODE_ENV === "production" || env.COOKIE_SECURE,
  sameSite: env.COOKIE_SAME_SITE,
};
const invalid = () =>
  new ApiError(401, "UNAUTHORIZED", "Thông tin đăng nhập không hợp lệ.");
async function issue(
  tx: Tx,
  user: { id: string; email: string; fullName: string; timezone: string },
) {
  const token = createHmac("sha256", env.JWT_REFRESH_SECRET)
    .update(randomBytes(48))
    .digest("base64url");
  const maxAge = env.JWT_REFRESH_EXPIRES_DAYS * 86400;
  await tx
    .insert(refreshTokens)
    .values({
      userId: user.id,
      tokenHash: hash(token),
      expiresAt: new Date(Date.now() + maxAge * 1000),
    });
  return { user, token, maxAge };
}
export function authRoutes(app: FastifyInstance) {
  const send = (
    reply: FastifyReply,
    session: Awaited<ReturnType<typeof issue>>,
  ) => {
    reply.setCookie("refresh_token", session.token, {
      ...cookie,
      maxAge: session.maxAge,
    });
    return ok({
      user: session.user,
      accessToken: app.jwt.sign({ id: session.user.id }),
    });
  };
  app.post("/auth/register", async (req, reply) => {
    const { email, password, fullName } = z
      .strictObject({
        ...credentials,
        password: z.string().min(8).max(256),
        fullName: label(120),
      })
      .parse(req.body);
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
    return send(
      reply,
      await db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({ email, fullName, passwordHash, timezone: env.APP_TIMEZONE })
          .returning(publicUser);
        await tx
          .insert(categories)
          .values(
            defaults.map((name, sortOrder) => ({
              userId: user.id,
              name,
              sortOrder,
              isDefault: true,
            })),
          );
        await tx.insert(userReflectionStats).values({ userId: user.id });
        return issue(tx, user);
      }),
    );
  });
  app.post("/auth/login", async (req, reply) => {
    const { email, password } = z.strictObject(credentials).parse(req.body);
    const [record] = await db
      .select({ ...publicUser, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.email, email));
    if (!record || !(await argon2.verify(record.passwordHash, password)))
      throw invalid();
    const { passwordHash, ...user } = record;
    return send(reply, await db.transaction((tx) => issue(tx, user)));
  });
  app.post("/auth/refresh", async (req, reply) => {
    const token = req.cookies.refresh_token;
    if (!token) throw invalid();
    return send(
      reply,
      await db.transaction(async (tx) => {
        const [old] = await tx
          .update(refreshTokens)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(refreshTokens.tokenHash, hash(token)),
              isNull(refreshTokens.revokedAt),
              gt(refreshTokens.expiresAt, new Date()),
            ),
          )
          .returning({ userId: refreshTokens.userId });
        if (!old) throw invalid();
        const [user] = await tx
          .select(publicUser)
          .from(users)
          .where(eq(users.id, old.userId));
        return issue(tx, user);
      }),
    );
  });
  app.post("/auth/logout", async (req, reply) => {
    const token = req.cookies.refresh_token;
    if (token)
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(refreshTokens.tokenHash, hash(token)),
            isNull(refreshTokens.revokedAt),
          ),
        );
    reply.clearCookie("refresh_token", cookie);
    return ok({ ok: true });
  });
}
