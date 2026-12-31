import { randomBytes, createHash, createHmac } from "node:crypto";
import argon2 from "argon2";
import { and, eq, isNull, sql } from "drizzle-orm";
import { LRUCache } from "lru-cache";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { db, type Tx } from "../../config/db.js";
import { env } from "../../config/env.js";
import { invalidateUser } from "../../config/cache.js";
import {
  users,
  publicUser,
  passwordResetRequests,
  refreshTokens,
} from "../../db/schema.js";
import { adminEmail, initializeUser } from "../../db/user-defaults.js";
import { ApiError, ok, label, uid } from "../../utils/api.js";
import { createGoogleTokenVerifier } from "./google.js";
import { makeHandle } from "../groups/utils.js";
import {
  hashPassword,
  newPasswordSchema,
  passwordChangeTarget,
  replacePassword,
  revokeRefreshTokens,
} from "./passwords.js";

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: { id: string; ver: number };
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
// Precomputed with the same Argon2id parameters as hashPassword.
const dummyPasswordHash = "$argon2id$v=19$m=19456,t=2,p=1$2L0AZFA++jOJA5ztRKa3dA$77+QS+tOjHXzbkHlkCyXakA+CjrMDkBTmx4K5kduLxc";
const sessionUser = { ...publicUser, tokenVersion: users.tokenVersion };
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
  { tokenVersion, ...user }: Pick<typeof users.$inferSelect, keyof typeof sessionUser>,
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
  return { user, tokenVersion, token, maxAge };
}
export function authRoutes(app: FastifyInstance, verifyGoogleIdToken = createGoogleTokenVerifier()) {
  const loginWindow = 15 * 60_000;
  const attempts = new LRUCache<string, { failures: number[]; pending: number }>({ max: 5000 });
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
      accessToken: app.jwt.sign({ id: session.user.id, ver: session.tokenVersion }),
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
    const { sub, email, fullName, avatarUrl } = await verifyGoogleIdToken(credential);
    const session = await db.transaction(async (tx) => {
      const findUser = () => tx
        .select({
          user: sessionUser,
          isLocked: users.isLocked,
          emailVerified: users.emailVerified,
          googleSub: users.googleSub,
        })
        .from(users)
        .where(sub ? sql`${users.googleSub} = ${sub} OR ${users.email} = ${email}` : eq(users.email, email))
        .for("no key update");
      let [record] = await findUser();
      if (!record) {
        const [created] = await tx.insert(users).values({
          email,
          emailVerified: true,
          googleSub: sub,
          handle: makeHandle(fullName),
          avatarUrl,
          fullName: Array.from(fullName).slice(0, 120).join(""),
          passwordHash: await hashPassword(randomBytes(32).toString("base64url")),
          timezone: env.APP_TIMEZONE,
          role: "user",
        }).onConflictDoNothing({ target: users.email }).returning(sessionUser);
        if (created) {
          await initializeUser(tx, created.id);
          return issue(tx, created);
        }
        // A concurrent registration committed while our insert waited.
        [record] = await findUser();
        if (!record) throw invalid();
      }
      requireUnlocked(record.isLocked);
      const needsSubSync = Boolean(sub && sub !== record.googleSub);
      const needsAvatarSync = Boolean(avatarUrl && avatarUrl !== record.user.avatarUrl);
      const needsHandleSync = !record.user.handle;
      if (needsSubSync || needsAvatarSync || needsHandleSync) {
        const [synced] = await tx
          .update(users)
          .set({
            ...(needsSubSync && { googleSub: sub }),
            ...(needsAvatarSync && { avatarUrl }),
            ...(needsHandleSync && { handle: makeHandle(record.user.fullName) }),
            updatedAt: new Date(),
          })
          .where(eq(users.id, record.user.id))
          .returning(sessionUser);
        if (synced) record.user = synced;
      }
      if (!record.emailVerified && record.user.role !== "admin") {
        record.user.tokenVersion = await replacePassword(
          tx, record.user.id, randomBytes(32).toString("base64url"), { verifyEmail: true },
        );
      }
      return issue(tx, record.user);
    });
    invalidateUser(session.user.id);
    return send(reply, session);
  });
  app.post("/auth/register", async () => {
    throw new ApiError(
      403,
      "GOOGLE_ONLY_REGISTRATION",
      "Vui lòng đăng nhập bằng Google để tạo tài khoản mới.",
    );
  });
  app.post("/auth/login", async (req, reply) => {
    const { email: loginInput, password } = z
      .strictObject({
        ...credentials,
        email: z.union([
          credentials.email,
          z.literal("admin"),
        ]),
      })
      .parse(req.body);
    const isAdminAlias = loginInput === "admin";
    const email = isAdminAlias && adminEmail ? adminEmail : loginInput;
    const entry = attempts.get(email) ?? { failures: [], pending: 0 };
    const cutoff = Date.now() - loginWindow;
    entry.failures = entry.failures.filter(time => time > cutoff);
    // Reserve a slot before awaiting I/O so concurrent attempts share the limit.
    if (entry.failures.length + entry.pending >= 10)
      throw new ApiError(429, "TOO_MANY_REQUESTS", "Quá nhiều lần đăng nhập. Vui lòng thử lại sau.");
    entry.pending++;
    attempts.set(email, entry);
    try {
      const session = await db.transaction(async (tx) => {
        const [record] = await tx
          .select({
            user: sessionUser,
            passwordHash: users.passwordHash,
            isLocked: users.isLocked,
          })
          .from(users)
          .where(isAdminAlias && !adminEmail ? eq(users.role, "admin") : eq(users.email, email))
          .limit(1)
          .for("share");
        const valid = await argon2.verify(record?.passwordHash ?? dummyPasswordHash, password);
        if (!valid || !record) {
          entry.failures.push(Date.now());
          throw invalid();
        }
        requireUnlocked(record.isLocked);
        return issue(tx, record.user);
      });
      entry.failures = [];
      return send(reply, session);
    } finally {
      entry.pending--;
      if (!entry.pending && !entry.failures.length && attempts.peek(email) === entry)
        attempts.delete(email);
    }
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
  const nameChangeCooldownMs = 30 * 86400_000;
  app.patch(
    "/auth/me",
    { config: { personal: true } },
    async (req) => {
      const userId = uid(req);
      const { fullName } = z
        .strictObject({ fullName: label(120) })
        .parse(req.body);
      const updated = await db.transaction(async (tx) => {
        const [current] = await tx
          .select(publicUser)
          .from(users)
          .where(eq(users.id, userId))
          .for("update");
        if (!current) throw invalid();
        if (current.fullName === fullName) return current;
        if (current.nameChangedAt) {
          const nextAllowedAt =
            current.nameChangedAt.getTime() + nameChangeCooldownMs;
          const remainingMs = nextAllowedAt - Date.now();
          if (remainingMs > 0) {
            const daysLeft = Math.ceil(remainingMs / 86400_000);
            const nextDate = new Intl.DateTimeFormat("vi-VN", {
              timeZone: env.APP_TIMEZONE,
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            }).format(new Date(nextAllowedAt));
            throw new ApiError(
              429,
              "NAME_CHANGE_COOLDOWN",
              `Bạn chỉ có thể đổi tên hiển thị 30 ngày một lần. Vui lòng thử lại sau ${daysLeft} ngày (${nextDate}).`,
            );
          }
        }
        const now = new Date();
        const [row] = await tx
          .update(users)
          .set({ fullName, nameChangedAt: now, updatedAt: now })
          .where(eq(users.id, userId))
          .returning(publicUser);
        return row;
      });
      if (!updated) throw invalid();
      invalidateUser(userId);
      return ok(updated);
    },
  );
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
          { keepTokenHash: token ? hash(token) : undefined },
        );
      });
      invalidateUser(userId);
      return ok({ ok: true });
    },
  );
  app.post("/auth/refresh", async (req, reply) => {
    const token = req.cookies.refresh_token;
    if (!token) throw invalid();
    const tokenHash = hash(token);
    const session = await db.transaction(async (tx) => {
      // Serialize rotations and password changes per user, then read the current token state.
      const [record] = await tx
        .select({ user: sessionUser, isLocked: users.isLocked })
        .from(users)
        .innerJoin(refreshTokens, eq(refreshTokens.userId, users.id))
        .where(eq(refreshTokens.tokenHash, tokenHash))
        .for("no key update", { of: users });
      if (!record) throw invalid();
      const [old] = await tx.select().from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, tokenHash)).for("update");
      if (!old) throw invalid();
      if (old.revokedAt !== null) {
        await revokeRefreshTokens(tx, record.user.id);
        return null; // Commit revocation before sending the unauthorized response.
      }
      requireUnlocked(record.isLocked);
      if (old.expiresAt <= new Date()) throw invalid();
      await tx.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.id, old.id));
      return issue(tx, record.user);
    });
    if (!session) throw invalid();
    return send(reply, session);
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
