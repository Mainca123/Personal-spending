import { randomBytes, createHash, createHmac } from "node:crypto";
import argon2 from "argon2";
import { and, eq, isNull, gt, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { db, type Tx } from "../../config/db.js";
import { env } from "../../config/env.js";
import {
  users,
  passwordResetRequests,
  refreshTokens,
} from "../../db/schema.js";
import { adminEmail, initializeUser } from "../../db/user-defaults.js";
import { ApiError, ok, label, uid } from "../../utils/api.js";
import { createGoogleTokenVerifier } from "./google.js";
import {
  hashPassword,
  newPasswordSchema,
  passwordChangeTarget,
  replacePassword,
} from "./passwords.js";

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
export const publicUser = {
  id: users.id,
  email: users.email,
  fullName: users.fullName,
  timezone: users.timezone,
  role: users.role,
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
export function requireUnlocked(isLocked: boolean) {
  if (isLocked)
    throw new ApiError(
      403,
      "ACCOUNT_LOCKED",
      "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.",
    );
}
async function issue(
  tx: Tx,
  user: Pick<typeof users.$inferSelect, keyof typeof publicUser>,
) {
  const token = createHmac("sha256", env.JWT_REFRESH_SECRET)
    .update(randomBytes(48))
    .digest("base64url");
  const maxAge = env.JWT_REFRESH_EXPIRES_DAYS * 86400;
  await tx.insert(refreshTokens).values({
    userId: user.id,
    tokenHash: hash(token),
    expiresAt: new Date(Date.now() + maxAge * 1000),
  });
  return { user, token, maxAge };
}
export function authRoutes(app: FastifyInstance, verifyGoogleIdToken = createGoogleTokenVerifier()) {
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
  app.get("/auth/providers", async () => ok({
    googleEnabled: Boolean(env.GOOGLE_CLIENT_ID),
    googleClientId: env.GOOGLE_CLIENT_ID || null,
  }));
  app.post("/auth/google", async (req, reply) => {
    if (!env.GOOGLE_CLIENT_ID)
      throw new ApiError(503, "GOOGLE_AUTH_DISABLED", "Đăng nhập Google chưa được cấu hình.");
    const { credential } = z.strictObject({ credential: z.string().min(20) }).parse(req.body);
    const { email, fullName } = await verifyGoogleIdToken(credential);
    const session = await db.transaction(async (tx) => {
      const findUser = () => tx
        .select({ user: publicUser, isLocked: users.isLocked })
        .from(users)
        .where(eq(users.email, email))
        .for("share");
      let [record] = await findUser();
      if (!record) {
        const [created] = await tx.insert(users).values({
          email,
          fullName: Array.from(fullName).slice(0, 120).join(""),
          passwordHash: await hashPassword(randomBytes(32).toString("base64url")),
          timezone: env.APP_TIMEZONE,
          role: "user",
        }).onConflictDoNothing({ target: users.email }).returning(publicUser);
        if (created) {
          await initializeUser(tx, created.id);
          return issue(tx, created);
        }
        // A concurrent registration committed while our insert waited.
        [record] = await findUser();
        if (!record) throw invalid();
      }
      requireUnlocked(record.isLocked);
      return issue(tx, record.user);
    });
    return send(reply, session);
  });
  app.post("/auth/register", async (req, reply) => {
    const { email, password, fullName } = z
      .strictObject({
        ...credentials,
        password: newPasswordSchema,
        fullName: label(120),
      })
      .parse(req.body);
    const passwordHash = await hashPassword(password);
    return send(
      reply,
      await db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({ email, fullName, passwordHash, timezone: env.APP_TIMEZONE })
          .returning(publicUser);
        await initializeUser(tx, user.id);
        return issue(tx, user);
      }),
    );
  });
  app.post("/auth/login", async (req, reply) => {
    const { email, password } = z
      .strictObject({
        ...credentials,
        email: z.union([
          credentials.email,
          z.literal("admin").transform(() => adminEmail),
        ]),
      })
      .parse(req.body);
    return send(
      reply,
      await db.transaction(async (tx) => {
        const [record] = await tx
          .select({
            user: publicUser,
            passwordHash: users.passwordHash,
            isLocked: users.isLocked,
          })
          .from(users)
          .where(eq(users.email, email))
          .for("share");
        if (!record || !(await argon2.verify(record.passwordHash, password)))
          throw invalid();
        requireUnlocked(record.isLocked);
        return issue(tx, record.user);
      }),
    );
  });
  app.post("/auth/forgot-password", async (req) => {
    const { email, note } = z
      .strictObject({
        email: credentials.email,
        note: z.string().trim().max(300).optional(),
      })
      .parse(req.body);
    await db.transaction(async (tx) => {
      const [user] = await tx
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(
          and(sql`lower(${users.email}) = ${email}`, eq(users.role, "user")),
        )
        .for("share");
      if (user)
        await tx
          .insert(passwordResetRequests)
          .values({ userId: user.id, email: user.email, note })
          .onConflictDoNothing();
    });
    return ok({
      ok: true,
      message: "Yêu cầu cấp lại mật khẩu đã được gửi tới quản trị viên.",
    });
  });
  app.post(
    "/auth/change-password",
    { config: { personal: true } },
    async (req) => {
      const userId = uid(req);
      await db.transaction(async (tx) => {
        const user = await passwordChangeTarget(tx, userId);
        const { currentPassword, newPassword } = z
          .strictObject({
            currentPassword: credentials.password,
            newPassword: newPasswordSchema,
          })
          .parse(req.body);
        if (!(await argon2.verify(user.passwordHash, currentPassword)))
          throw invalid();
        const token = req.cookies.refresh_token;
        await replacePassword(
          tx,
          userId,
          newPassword,
          token ? hash(token) : undefined,
        );
      });
      return ok({ ok: true });
    },
  );
  app.post("/auth/refresh", async (req, reply) => {
    const token = req.cookies.refresh_token;
    if (!token) throw invalid();
    return send(
      reply,
      await db.transaction(async (tx) => {
        // Lock the user before the token, as password changes do. This keeps a
        // concurrent rotation from issuing a new session after revocation.
        const tokenHash = hash(token);
        const [record] = await tx
          .select({ user: publicUser, isLocked: users.isLocked })
          .from(users)
          .innerJoin(refreshTokens, eq(refreshTokens.userId, users.id))
          .where(eq(refreshTokens.tokenHash, tokenHash))
          .for("share", { of: users });
        if (!record) throw invalid();
        requireUnlocked(record.isLocked);
        const [old] = await tx
          .update(refreshTokens)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(refreshTokens.tokenHash, tokenHash),
              isNull(refreshTokens.revokedAt),
              gt(refreshTokens.expiresAt, new Date()),
            ),
          )
          .returning({ userId: refreshTokens.userId });
        if (!old) throw invalid();
        return issue(tx, record.user);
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
