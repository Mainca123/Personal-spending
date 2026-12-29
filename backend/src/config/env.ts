import { resolve } from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

// Đọc ưu tiên từ file .env ở thư mục gốc (dùng chung cho cả BE, FE, Docker), fallback về backend/.env
dotenv.config({ path: resolve(process.cwd(), "../.env") });
dotenv.config();

const positive = z.coerce.number().int().positive();
const flag = z.enum(["true", "false"]).transform((v) => v === "true");
const secret = z.string().min(32);
const config = z
  .object({
    NODE_ENV: z.enum(["production", "development", "test"]),
    HOST: z.string().min(1),
    PORT: positive.max(65535),
    APP_TIMEZONE: z.string().refine((v) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: v });
        return true;
      } catch {
        return false;
      }
    }),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    DB_POOL_MAX: positive,
    DB_POOL_IDLE_TIMEOUT_MS: positive,
    DB_SSL: flag,
    JWT_ACCESS_SECRET: secret,
    JWT_REFRESH_SECRET: secret,
    JWT_ACCESS_EXPIRES_IN: z.string().regex(/^\d+[smhd]$/),
    JWT_REFRESH_EXPIRES_DAYS: positive,
    GOOGLE_CLIENT_ID: z.string().trim().optional().default(""),
    NINE_ROUTER_BASE_URL: z.url({ protocol: /^https?$/ }).default("http://127.0.0.1:20128/v1"),
    NINE_ROUTER_API_KEY: z.string().trim().default(""),
    NINE_ROUTER_MODEL: z.string().trim().default(""),
    OCR_SPACE_API_KEY: z.string().trim().default(""),
    OCR_SPACE_ENDPOINT: z.url({ protocol: /^https?$/ }).default("https://api.ocr.space/parse/image"),
    RESEND_API_KEY: z.string().trim().default(""),
    MAIL_FROM: z.string().trim().default(""),
    COOKIE_SECURE: flag,
    COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]),
    FRONTEND_URL: z
      .string()
      .transform((v) => v.split(",").map((s) => s.trim()))
      .pipe(z.array(z.url({ protocol: /^https?$/ }))),
    SEPAY_WEBHOOK_API_KEY: z.string().min(1),
    SEPAY_DEFAULT_PREFIX: z.string().trim().min(1).max(20),
    CACHE_MAX_ITEMS: positive,
    CACHE_DASHBOARD_TTL_MS: positive,
    CACHE_BANK_TTL_MS: positive,
    RATE_LIMIT_AUTH_MAX: positive,
    RATE_LIMIT_API_MAX: positive,
    RATE_LIMIT_WEBHOOK_MAX: positive,
  })
  .refine(
    (v) =>
      v.NODE_ENV !== "production" ||
      ![
        v.JWT_ACCESS_SECRET,
        v.JWT_REFRESH_SECRET,
        v.SEPAY_WEBHOOK_API_KEY,
      ].some((s) => s.startsWith("change_me")),
    "Replace example secrets in production",
  );
export const env = config.parse(process.env);
