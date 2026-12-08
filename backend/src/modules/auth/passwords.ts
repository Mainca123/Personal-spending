import argon2 from "argon2";
import { and, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "../../config/db.js";
import { refreshTokens, users } from "../../db/schema.js";
import { ApiError, required } from "../../utils/api.js";

export const newPasswordSchema = z.string().min(8).max(256);
export const hashPassword = (password: string) =>
  argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

export async function passwordChangeTarget(tx: Tx, userId: string) {
  const [user] = await tx
    .select({ role: users.role, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, userId))
    .for("no key update");
  if (required(user).role === "admin") {
    throw new ApiError(
      403,
      "ADMIN_PASSWORD_LOCKED",
      "Tài khoản quản trị mặc định không được phép tự thay đổi mật khẩu.",
    );
  }
  return user;
}

export async function replacePassword(
  tx: Tx,
  userId: string,
  password: string,
  keepTokenHash?: string,
) {
  const passwordHash = await hashPassword(password);
  const now = new Date();
  await tx
    .update(users)
    .set({ passwordHash, updatedAt: now })
    .where(eq(users.id, userId));
  await tx
    .update(refreshTokens)
    .set({ revokedAt: now })
    .where(
      and(
        eq(refreshTokens.userId, userId),
        isNull(refreshTokens.revokedAt),
        keepTokenHash ? ne(refreshTokens.tokenHash, keepTokenHash) : undefined,
      ),
    );
}
