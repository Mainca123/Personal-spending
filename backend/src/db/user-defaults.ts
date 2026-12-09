import type { Tx } from "../config/db.js";
import { categories, userReflectionStats } from "./schema.js";

export const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const defaultCategories = [
  "Ăn uống",
  "Di chuyển",
  "Mua sắm",
  "Hóa đơn & Nhà cửa",
  "Sức khỏe",
  "Học tập",
  "Giải trí",
  "Khác",
];

export async function initializeUser(tx: Tx, userId: string) {
  await tx
    .insert(categories)
    .values(
      defaultCategories.map((name, sortOrder) => ({
        userId,
        name,
        sortOrder,
        isDefault: true,
      })),
    )
    .onConflictDoNothing();
  await tx.insert(userReflectionStats).values({ userId }).onConflictDoNothing();
}
