import { db, pool } from "../config/db.js";
import { env } from "../config/env.js";
import { hashPassword } from "../modules/auth/passwords.js";
import { users, vietnamBanks } from "./schema.js";
import { adminEmail, initializeUser } from "./user-defaults.js";
const banks = [
  ["ICB", "970415", "VietinBank", "Công Thương Việt Nam"],
  ["VCB", "970436", "Vietcombank", "Ngoại thương Việt Nam"],
  ["BIDV", "970418", "BIDV", "Đầu tư và Phát triển Việt Nam"],
  ["MB", "970422", "MBBank", "Quân đội"],
  ["TCB", "970407", "Techcombank", "Kỹ thương Việt Nam"],
  ["ACB", "970416", "ACB", "Á Châu"],
  ["VPB", "970432", "VPBank", "Việt Nam Thịnh Vượng"],
  ["TPB", "970423", "TPBank", "Tiên Phong"],
  ["STB", "970403", "Sacombank", "Sài Gòn Thương Tín"],
  ["MSB", "970426", "MSB", "Hàng Hải Việt Nam"],
  ["VIB", "970441", "VIB", "Quốc Tế Việt Nam"],
  ["HDB", "970437", "HDBank", "Phát triển Thành phố Hồ Chí Minh"],
  ["OCB", "970448", "OCB", "Phương Đông"],
  ["SHB", "970443", "SHB", "Sài Gòn – Hà Nội"],
  [
    "AGRIBANK",
    "970405",
    "Agribank",
    "Nông nghiệp và Phát triển Nông thôn Việt Nam",
  ],
  ["CAKE", "546034", "Cake by VPBank", "Cake by VPBank"],
];
try {
  await db
    .insert(vietnamBanks)
    .values(
      banks.map(([code, bin, shortName, name], i) => ({
        code,
        bin,
        shortName,
        fullName:
          code === "CAKE"
            ? name
            : (code === "AGRIBANK" ? "Ngân hàng " : "Ngân hàng TMCP ") + name,
        appId: code === "AGRIBANK" ? "vba" : code.toLowerCase(),
        sortOrder: i + 1,
        requiresSevqr: code === "ICB",
        supportsSepayOut: ["ICB", "TPB", "STB"].includes(code),
      })),
    )
    .onConflictDoNothing();
  const initialAdminPassword = (process.env.ADMIN_INITIAL_PASSWORD || "").trim();
  if (adminEmail && initialAdminPassword) {
    await db.transaction(async (tx) => {
      const [admin] = await tx
        .insert(users)
        .values({
          email: adminEmail,
          fullName: "Quản trị viên",
          role: "admin",
          timezone: env.APP_TIMEZONE,
          emailVerified: true,
          passwordHash: await hashPassword(initialAdminPassword),
        })
        .onConflictDoNothing()
        .returning({ id: users.id });
      if (admin) await initializeUser(tx, admin.id);
    });
  }
} finally {
  await pool.end();
}
