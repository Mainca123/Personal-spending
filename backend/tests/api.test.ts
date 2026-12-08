import { beforeAll, afterAll, it, expect } from "vitest";
import { mkdtemp, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createServer } from "node:net";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import EmbeddedPostgres from "embedded-postgres";
import dotenv from "dotenv";
import type { FastifyInstance, HTTPMethods } from "fastify";

let pg: EmbeddedPostgres, app: FastifyInstance;
let token: string, other: string, category: string, account: string;
async function call(
  method: HTTPMethods,
  path: string,
  body?: object,
  auth = token,
) {
  return app.inject({
    method,
    url: "/api/v1" + path,
    payload: body,
    headers: auth ? { authorization: "Bearer " + auth } : {},
  });
}
async function data(
  method: HTTPMethods,
  path: string,
  body?: object,
  auth = token,
) {
  const res = await call(method, path, body, auth);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().data;
}
beforeAll(async () => {
  const listener = createServer();
  await new Promise<void>((r) => listener.listen(0, "127.0.0.1", r));
  const port = (listener.address() as { port: number }).port;
  await new Promise<void>((r) => listener.close(() => r()));
  const password = randomBytes(24).toString("hex");
  pg = new EmbeddedPostgres({
    databaseDir: await mkdtemp(resolve("node_modules/.pg-test-")),
    port,
    password,
    persistent: false,
    initdbFlags: ["--encoding=UTF8"],
    onLog: () => {},
  });
  await pg.initialise();
  await pg.start();
  Object.assign(process.env, dotenv.parse(await readFile(".env.example")), {
    NODE_ENV: "test",
    DATABASE_URL:
      "postgresql://postgres:" + password + "@127.0.0.1:" + port + "/postgres",
  });
  for (const script of ["migrate", "migrate", "seed", "seed"]) {
    execFileSync(
      process.execPath,
      ["--import", "tsx", "src/db/" + script + ".ts"],
      { stdio: "pipe" },
    );
  }
  app = await (await import("../src/app.js")).buildApp();
  for (const email of ["owner@example.com", "other@example.com"]) {
    const session = await data(
      "POST",
      "/auth/register",
      { email, password: "correct-password", fullName: "Test User" },
      "",
    );
    if (!token) token = session.accessToken;
    else other = session.accessToken;
  }
  const cats = await data("GET", "/categories");
  expect(cats).toHaveLength(8);
  category = cats[0].id;
  account = (
    await data("POST", "/banks/accounts", {
      bankCode: "ICB",
      accountNumber: "12345",
      accountHolder: "Test User",
      sepayEnabled: true,
      isDefault: true,
    })
  ).id;
}, 120000);
afterAll(async () => {
  if (app) {
    await app.close();
    await (await import("../src/config/db.js")).pool.end();
  }
  if (pg) await pg.stop();
}, 30000);
it("connects to PostgreSQL and rotates and revokes refresh cookies", async () => {
  expect((await app.inject("/health")).json()).toEqual({
    success: true,
    data: { database: "ok" },
  });
  expect(await data("GET", "/banks/catalog")).toHaveLength(16);
  expect((await call("GET", "/auth/me", undefined, "")).statusCode).toBe(401);
  expect((await data("GET", "/auth/me")).email).toBe("owner@example.com");
  const login = await call("POST", "/auth/login", {
    email: "owner@example.com",
    password: "correct-password",
  });
  const cookie = login.cookies[0];
  expect(cookie.httpOnly).toBe(true);
  const session = (path: string, value: string) =>
    app.inject({
      method: "POST",
      url: "/api/v1/auth/" + path,
      cookies: { refresh_token: value },
    });
  const results = await Promise.all([
    session("refresh", cookie.value),
    session("refresh", cookie.value),
  ]);
  expect(results.map((r) => r.statusCode).sort()).toEqual([200, 401]);
  const next = results.find((r) => r.statusCode === 200)!.cookies[0].value;
  expect((await session("logout", next)).json().data.ok).toBe(true);
  expect((await session("refresh", next)).statusCode).toBe(401);
});
it("isolates transactions and related resources between users", async () => {
  const values = {
    amount: 25,
    categoryId: category,
    bankAccountId: account,
    description: "test",
  };
  const tx = await data("POST", "/transactions", values);
  for (const method of ["GET", "PATCH", "DELETE"] as const)
    expect(
      (
        await call(
          method,
          "/transactions/" + tx.id,
          method === "PATCH" ? { amount: 26 } : undefined,
          other,
        )
      ).statusCode,
    ).toBe(404);
  expect((await call("POST", "/transactions", values, other)).statusCode).toBe(
    404,
  );
  expect(
    (
      await call(
        "PATCH",
        "/banks/accounts/" + account,
        { isDefault: true },
        other,
      )
    ).statusCode,
  ).toBe(404);
  expect(await data("GET", "/transactions", undefined, other)).toEqual([]);
  await data("DELETE", "/transactions/" + tx.id);
});
it("confirms QR once on concurrent webhook deliveries and invalidates cached monthly totals", async () => {
  const month = "2026-02";
  const budget = { month, categoryId: null, amountLimit: 100000 };
  await data("POST", "/budgets", budget);
  expect((await call("POST", "/budgets", budget)).json().error.code).toBe(
    "BUDGET_ALREADY_EXISTS",
  );
  await data("POST", "/budgets", { ...budget, categoryId: category });
  const q = {
    bankAccountId: account,
    categoryId: category,
    qrType: "static",
    modifiable: true,
    recipientBankBin: "970436",
    recipientAccount: "99999",
  };
  const qr = await data("POST", "/transactions/qr-init", q);
  expect(qr.trackingCode).toMatch(/^SEVQR CT[A-Z0-9]{6}$/);
  expect((await data("GET", "/stats/overview?month=" + month)).totalSpent).toBe(
    0,
  );
  const event = {
    id: 92705,
    gateway: "VietinBank",
    transactionDate: "2026-02-01 00:02:00",
    accountNumber: "12345",
    content: qr.finalDescription,
    transferType: "out",
    transferAmount: 80000,
    referenceCode: "FT0001",
  };
  const hook = (key: string, body = event) =>
    app.inject({
      method: "POST",
      url: "/api/webhooks/sepay",
      headers: { authorization: "Apikey " + key },
      payload: body,
    });
  expect((await hook("invalid")).statusCode).toBe(401);
  const key = process.env.SEPAY_WEBHOOK_API_KEY!;
  for (const r of await Promise.all([hook(key), hook(key)]))
    expect(r.json()).toEqual({ success: true });
  expect(await data("GET", "/transactions/" + qr.transaction.id)).toMatchObject(
    { status: "confirmed", amount: 80000, sepayTxId: 92705 },
  );
  const stats = await data("GET", "/stats/overview?month=" + month);
  expect(stats).toMatchObject({
    totalSpent: 80000,
    totalIncome: 0,
    alertCount: { warning: 2, exceeded: 0 },
  });
  expect(stats.dailyTrend[0]).toEqual({ date: "2026-02-01", total: 80000 });
  expect(stats.byCategory[0].percent).toBe(100);
  const fallback = { ...event, id: 92706, content: "khác" };
  await Promise.all([hook(key, fallback), hook(key, fallback)]);
  const page = await call(
    "GET",
    "/transactions?month=" + month + "&status=confirmed&direction=out&limit=1",
  );
  expect(page.json().meta).toEqual({ page: 1, limit: 1, total: 2 });
  expect(
    (await data("GET", "/budgets?month=" + month)).overall.alertLevel,
  ).toBe("exceeded");
  for (const qrType of ["static", "dynamic"]) {
    const manual = await data("POST", "/transactions/qr-init", {
      ...q,
      qrType,
      originalDescription: "ORDER 123",
    });
    expect(manual).toMatchObject({
      finalDescription: "ORDER 123",
      trackingCode: null,
      willAutoConfirmBySePay: false,
    });
    const confirm = qrType === "static";
    expect(
      (
        await data(
          "PATCH",
          "/transactions/" +
            manual.transaction.id +
            (confirm ? "/confirm" : "/cancel"),
          confirm ? { amount: 10 } : undefined,
        )
      ).status,
    ).toBe(confirm ? "confirmed" : "cancelled");
  }
});
it("enforces concurrent daily caps and recalculates bonuses after deletions", async () => {
  const logDate = "2026-12-03";
  const add = (type: string, date = logDate) =>
    call("POST", "/reflections", { type, logDate: date, content: "Entry" });
  for (const date of ["2026-12-01", "2026-12-02"]) await add("good", date);
  for (const [type, max] of [
    ["good", 5],
    ["bad", 2],
  ] as const) {
    const results = await Promise.all(
      Array.from({ length: max + 1 }, () => add(type)),
    );
    expect(results.filter((r) => r.statusCode === 200)).toHaveLength(max);
    const failure = results.find((r) => r.statusCode === 422);
    expect(failure?.json().error.code).toBe(
      type.toUpperCase() + "_LIMIT_EXCEEDED",
    );
  }
  const journal = await data("GET", "/reflections?date=" + logDate);
  expect(journal.stats).toMatchObject({
    totalPoints: 70,
    currentStreak: 3,
    longestStreak: 3,
  });
  expect(journal.isDayComplete).toBe(true);
  expect(
    (await data("GET", "/reflections/history?month=2026-12"))[2],
  ).toMatchObject({ goodCount: 5, badCount: 2, isComplete: true });
  const second = await data("GET", "/reflections?date=2026-12-02");
  expect(
    (await data("DELETE", "/reflections/" + second.good[0].id)).stats,
  ).toMatchObject({ totalPoints: 45, currentStreak: 1, longestStreak: 1 });
});
it("scopes goal hierarchy and summary to the owner and selected period", async () => {
  const parent = await data("POST", "/goals", {
    scope: "long_term",
    title: "Kế hoạch",
  });
  const values = {
    scope: "daily",
    periodKey: "2026-12-08",
    parentId: parent.id,
    title: "Việc nhỏ",
  };
  expect((await call("POST", "/goals", values, other)).statusCode).toBe(404);
  const child = await data("POST", "/goals", values);
  expect(
    (
      await data("PATCH", "/goals/" + child.id + "/toggle", {
        isCompleted: true,
      })
    ).completedAt,
  ).toBeTruthy();
  expect(await data("GET", "/goals/summary?date=2026-12-08")).toEqual({
    daily: { completed: 1, total: 1 },
    monthly: { completed: 0, total: 0 },
    longTerm: { completed: 0, total: 1 },
  });
  expect(
    (await call("PATCH", "/goals/" + parent.id, { parentId: child.id }))
      .statusCode,
  ).toBe(400);
  expect(
    await data("GET", "/goals?scope=daily&periodKey=2026-12-08"),
  ).toHaveLength(1);
  await data("DELETE", "/goals/" + parent.id);
  expect((await data("GET", "/goals?scope=daily"))[0].parentId).toBeNull();
});

it("keeps account defaults unique and updates budgets after edits and category deletion", async () => {
  const bank = await data("POST", "/banks/accounts", {
    bankCode: "VCB",
    accountNumber: "002",
    accountHolder: "User",
    isDefault: true,
  });
  expect(
    (await data("GET", "/banks/accounts")).filter(
      (a: { isDefault: boolean }) => a.isDefault,
    ),
  ).toHaveLength(1);
  await data("PATCH", "/banks/accounts/" + account, { isDefault: true });
  expect((await data("GET", "/banks/accounts"))[0].id).toBe(account);
  await data("DELETE", "/banks/accounts/" + bank.id);
  const cat = await data("POST", "/categories", {
    name: "Đi chợ",
    icon: "bag",
    color: "#123456",
  });
  const month = "2026-03",
    categoryId = cat.id;
  const b = await data("POST", "/budgets", {
    month,
    categoryId,
    amountLimit: 1000,
  });
  await data("PATCH", "/budgets/" + b.id, { warnThreshold: 60 });
  const tx = await data("POST", "/transactions", {
    categoryId,
    amount: 800,
    transactionDate: "2026-03-31T16:59:59Z",
    description: "Mua rau",
  });
  await data("PATCH", "/transactions/" + tx.id, { amount: 600 });
  await data("PATCH", "/categories/" + cat.id, { name: "Chợ sáng" });
  const summary = await data("GET", "/budgets?month=" + month);
  expect(summary.byCategory[0]).toMatchObject({
    categoryName: "Chợ sáng",
    spentAmount: 600,
    alertLevel: "warning",
  });
  await data("DELETE", "/budgets/" + b.id);
  await data("DELETE", "/categories/" + cat.id);
  expect((await data("GET", "/transactions/" + tx.id)).categoryId).toBeNull();
});

it("edits a reflection without changing its points and prevents cross-user changes", async () => {
  const entry = await data("POST", "/reflections", {
    type: "bad",
    logDate: "2026-11-02",
    content: "Entry",
  });
  const url = "/reflections/" + entry.item.id;
  expect(
    (await call("PATCH", url, { content: "Other" }, other)).statusCode,
  ).toBe(404);
  expect((await call("DELETE", url, undefined, other)).statusCode).toBe(404);
  expect(await data("PATCH", url, { improvementPlan: "Đi sớm" })).toMatchObject(
    { pointsAwarded: 0, improvementPlan: "Đi sớm" },
  );
});
