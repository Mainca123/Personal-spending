import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import { z, ZodError } from "zod";
import { env } from "./config/env.js";
import { pool } from "./config/db.js";
import { userStatusCache } from "./config/cache.js";
import { ApiError, uid, ok, required } from "./utils/api.js";
import { authRoutes, requireUnlocked } from "./modules/auth/index.js";
import type { GoogleTokenVerifier } from "./modules/auth/google.js";
import { adminRoutes } from "./modules/admin/index.js";
import { bankRoutes, catalogRoute } from "./modules/banks/index.js";
import { categoryRoutes } from "./modules/categories/index.js";
import { budgetRoutes } from "./modules/budgets/index.js";
import { transactionRoutes } from "./modules/transactions/index.js";
import { statsRoutes } from "./modules/stats/index.js";
import { webhookRoutes } from "./modules/webhooks/index.js";
import { goalRoutes } from "./modules/goals/index.js";
import { reflectionRoutes } from "./modules/reflections/index.js";
import { adviceRoutes } from "./modules/advice/index.js";
import { reminderRoutes } from "./modules/reminders/index.js";
import { groupRoutes } from "./modules/groups/index.js";

export async function buildApp(
  { verifyGoogleIdToken }: { verifyGoogleIdToken?: GoogleTokenVerifier } = {},
) {
  const app = Fastify({
    logger: env.NODE_ENV !== "test",
    bodyLimit: 65536,
    trustProxy: (_address, hop) => hop === 0,
  });
  await app.register(helmet);
  await app.register(cors, {
    origin: env.FRONTEND_URL,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  });
  await app.register(cookie);
  await app.register(jwt, {
    secret: env.JWT_ACCESS_SECRET,
    sign: { expiresIn: env.JWT_ACCESS_EXPIRES_IN },
  });
  await app.register(rateLimit, { global: false, timeWindow: "1 minute" });
  const queryRoutes = new Set([
    "/api/v1/admin/users",
    "/api/v1/admin/reset-requests",
    "/api/v1/budgets",
    "/api/v1/stats/overview",
    "/api/v1/transactions",
    "/api/v1/goals",
    "/api/v1/goals/summary",
    "/api/v1/reflections",
    "/api/v1/reflections/history",
    "/api/v1/groups/:id",
    "/api/v1/groups/:id/members",
    "/api/v1/groups/users/search",
    "/api/v1/ai/spending/preview",
  ]);
  const empty = z.strictObject({});
  app.addHook("preValidation", async (req) => {
    const route = req.routeOptions.url;
    if (!route || req.method === "OPTIONS") return;
    const acceptsQuery = ["GET", "HEAD"].includes(req.method) && queryRoutes.has(route);
    if (!acceptsQuery)
      empty.parse(req.query);
    if (
      req.method === "DELETE" ||
      route.endsWith("/cancel") ||
      route.endsWith("/auth/logout") ||
      route.endsWith("/auth/refresh")
    ) {
      if (req.body != null) empty.parse(req.body);
    }
  });
  app.addHook("onRequest", async (req) => {
    const route = req.routeOptions.url ?? req.url.split("?", 1)[0];
    if (!route.startsWith("/api/v1/auth/") ||
        !["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return;
    const { origin, cookie } = req.headers;
    const cookieRoute = route === "/api/v1/auth/refresh" || route === "/api/v1/auth/logout";
    const invalidOrigin = origin !== undefined && !env.FRONTEND_URL.includes(origin);
    const missingOrigin = cookieRoute && env.NODE_ENV === "production" &&
      cookie !== undefined && origin === undefined && req.headers["sec-fetch-site"] !== "same-origin";
    if (invalidOrigin || missingOrigin) {
      throw new ApiError(403, "FORBIDDEN", "Nguồn yêu cầu không hợp lệ.");
    }
  });
  // Authenticate protected endpoints before selecting the rate-limit bucket.
  app.addHook("onRequest", async (req) => {
    const { admin, personal } = req.routeOptions.config;
    if (!admin && !personal) return;
    const forbidden = () =>
      new ApiError(403, "FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
    let payload;
    try {
      payload = await req.jwtVerify<{ id: string; ver: number }>();
    } catch (error) {
      if (admin) throw forbidden();
      throw error;
    }
    const userId = uid(req).toLowerCase();
    const record = userStatusCache.get(userId) ?? await userStatusCache.fetch(userId);
    if (!record && admin) throw forbidden();
    const { isLocked, tokenVersion, ...user } = required(record);
    if (payload.ver !== tokenVersion)
      throw new ApiError(401, "UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
    requireUnlocked(isLocked);
    if (admin && user.role !== "admin") throw forbidden();
    req.user = user;
  });
  app.addHook(
    "onRequest",
    app.rateLimit({
      max: (req) => {
        if (req.routeOptions.url === "/api/webhooks/sepay")
          return env.RATE_LIMIT_WEBHOOK_MAX;
        if (req.routeOptions.url === "/api/v1/transactions/scan-receipt")
          return 10;
        if (
          req.routeOptions.url?.startsWith("/api/v1/auth/") &&
          !req.routeOptions.config.personal
        )
          return env.RATE_LIMIT_AUTH_MAX;
        return env.RATE_LIMIT_API_MAX;
      },
      keyGenerator: (req) =>
        req.user?.id ??
        (req.routeOptions.url === "/api/webhooks/sepay"
          ? "webhook:"
          : req.routeOptions.url?.startsWith("/api/v1/auth/")
            ? "auth:"
            : "api:") + req.ip,
    }),
  );
  app.setNotFoundHandler((_, reply) =>
    reply.code(404).send({
      success: false,
      error: { code: "NOT_FOUND", message: "Không tìm thấy tài nguyên." },
    }),
  );
  app.setErrorHandler(
    (
      err: Error & {
        statusCode?: number;
        code?: string;
        cause?: { code?: string; constraint?: string };
      },
      req,
      reply,
    ) => {
      let status = err.statusCode ?? 500,
        code = "INTERNAL_ERROR",
        message = "Lỗi máy chủ.";
      if (err instanceof ApiError) {
        code = err.code;
        message = err.message;
      } else if (err instanceof ZodError) {
        status = 400;
        code = "VALIDATION_ERROR";
        message = "Dữ liệu không hợp lệ.";
      } else if (err.cause?.code === "23505") {
        status = 409;
        const budget = err.cause.constraint?.startsWith("uq_budgets");
        code = budget ? "BUDGET_ALREADY_EXISTS" : "ALREADY_EXISTS";
        message = budget
          ? "Ngân sách cho danh mục này trong tháng đã tồn tại."
          : "Dữ liệu đã tồn tại.";
      } else if (err.cause?.code === "23503") {
        status = 409;
        code = "REFERENCE_CONFLICT";
        message = "Tài nguyên liên quan đã thay đổi.";
      } else if (status === 401) {
        code = "UNAUTHORIZED";
        message = "Phiên đăng nhập không hợp lệ.";
      } else if (status === 429) {
        code = "RATE_LIMITED";
        message = "Quá nhiều yêu cầu.";
      } else if (status < 500) {
        code = "INVALID_REQUEST";
        message = "Yêu cầu không hợp lệ.";
      } else
        req.log.error(
          { errorType: err.name, dbCode: err.cause?.code },
          "Request failed",
        );
      return reply
        .code(status)
        .send({ success: false, error: { code, message } });
    },
  );
  app.get("/health", async () => {
    try {
      await pool.query("SELECT 1");
    } catch {
      throw new ApiError(
        503,
        "DATABASE_UNAVAILABLE",
        "Không kết nối được cơ sở dữ liệu.",
      );
    }
    return ok({ database: "ok" });
  });
  webhookRoutes(app);
  await app.register(
    async (api) => {
      authRoutes(api, verifyGoogleIdToken);
      await api.register(adminRoutes, { prefix: "/admin" });
      catalogRoute(api);
      await api.register(async (personal) => {
        personal.addHook("onRoute", (route) => {
          route.config = { ...route.config, personal: true };
        });
        personal.get("/auth/me", async (req) => ok(req.user));
        bankRoutes(personal);
        categoryRoutes(personal);
        budgetRoutes(personal);
        transactionRoutes(personal);
        statsRoutes(personal);
        goalRoutes(personal);
        adviceRoutes(personal);
        reminderRoutes(personal);
        reflectionRoutes(personal);
        groupRoutes(personal);
      });
    },
    { prefix: "/api/v1" },
  );
  return app;
}
declare module "fastify" {
  interface FastifyContextConfig {
    personal?: boolean;
    admin?: boolean;
  }
}
