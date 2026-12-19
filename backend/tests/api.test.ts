import { beforeAll, beforeEach, afterAll, it, expect, vi, onTestFinished } from "vitest";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { createServer } from "node:net";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import EmbeddedPostgres from "embedded-postgres";
import postgres from "pg";
import argon2 from "argon2";
import dotenv from "dotenv";
import type { FastifyInstance, HTTPMethods } from "fastify";

let pg: EmbeddedPostgres, app: FastifyInstance;
let stopDatabase: (() => Promise<void>) | undefined;
let token: string, other: string, category: string, account: string;
async function calendarOn(date: string) {
  const api = await import("../src/utils/api.js");
  const clock = vi.spyOn(api, "today").mockReturnValue(date);
  onTestFinished(() => { clock.mockRestore(); });
  return (value: string) => { clock.mockReturnValue(value); };
}
const googleClientId = "test-client.apps.googleusercontent.com";
const googleKey = generateKeyPairSync("rsa", { modulusLength: 2048 });
const googleJwk = { ...googleKey.publicKey.export({ format: "jwk" }), kid: "test-key" };
const fetchKeys = vi.fn(async () => Response.json({ keys: [googleJwk] }));
let clientNumber = 0;
let clientAddress = "198.51.100.1";
beforeEach(() => { clientAddress = "203.0.113." + ++clientNumber; });

function googleCredential(claims: Record<string, unknown> = {}, header = { alg: "RS256", kid: googleJwk.kid }) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const payload = encode({
    iss: "https://accounts.google.com",
    aud: googleClientId,
    exp: Math.floor(Date.now() / 1000) + 300,
    email: "GoogleUser@example.com",
    email_verified: true,
    ...claims,
  });
  const data = encode(header) + "." + payload;
  return data + "." + sign("RSA-SHA256", Buffer.from(data), googleKey.privateKey).toString("base64url");
}
const googleLogin = (credential: string) => app.inject({
  method: "POST",
  url: "/api/v1/auth/google",
  remoteAddress: clientAddress,
  payload: { credential },
});
async function call(
  method: HTTPMethods,
  path: string,
  body?: object,
  auth = token,
) {
  return app.inject({
    method,
    url: "/api/v1" + path,
    remoteAddress: clientAddress,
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
  const databaseDir = await mkdtemp(resolve("node_modules/.pg-test-"));
  pg = new EmbeddedPostgres({
    databaseDir,
    port,
    password,
    persistent: false,
    initdbFlags: ["--encoding=UTF8"],
    onLog: () => {},
  });
  await pg.initialise();
  if (process.platform === "win32") {
    // The embedded runner uses taskkill on Windows. pg_ctl targets just this
    // temporary cluster and waits for PostgreSQL to shut down cleanly.
    const { pg_ctl, postgres } = await import(
      "@embedded-postgres/windows-" + process.arch
    );
    const server = spawn(postgres, ["-D", databaseDir, "-p", String(port)], {
      windowsHide: true,
      env: { ...process.env, LC_MESSAGES: "C" },
      stdio: ["ignore", "ignore", "pipe"],
    });
    const closed = once(server, "close");
    stopDatabase = async () => {
      if (server.exitCode === null) {
        execFileSync(pg_ctl, ["stop", "-D", databaseDir, "-m", "fast", "-w"], {
          windowsHide: true,
        });
      }
      await closed;
      await rm(databaseDir, { recursive: true });
    };
    await new Promise<void>((ready, reject) => {
      server.once("error", reject);
      server.once("exit", (code) =>
        reject(new Error("PostgreSQL exited with code " + code)),
      );
      server.stderr.setEncoding("utf8").on("data", (message: string) => {
        if (message.includes("database system is ready to accept connections"))
          ready();
      });
    });
  } else {
    await pg.start();
    stopDatabase = () => pg.stop();
  }
  const testAdminEmail = "admin-fixture@example.test";
  const testAdminPassword = "TestFixturePass123!";
  Object.assign(process.env, dotenv.parse(await readFile(".env.example")), {
    NODE_ENV: "test",
    ADMIN_EMAIL: testAdminEmail,
    ADMIN_INITIAL_PASSWORD: testAdminPassword,
    RATE_LIMIT_AUTH_MAX: "40",
    RATE_LIMIT_API_MAX: "300", // Integration cases share one authenticated fixture.
    GOOGLE_CLIENT_ID: googleClientId,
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
  const { createGoogleTokenVerifier } = await import("../src/modules/auth/google.js");
  app = await (await import("../src/app.js")).buildApp({
    verifyGoogleIdToken: createGoogleTokenVerifier(fetchKeys),
  });
  for (const email of ["owner@example.com", "other@example.com"]) {
    const session = await data(
      "POST",
      "/auth/register",
      { email, password: "correct-password", fullName: "Test User" },
      "",
    );
    if (!token) token = session.accessToken;
    else other = session.accessToken;
    expect(session.user.role).toBe("user");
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
it.runIf(process.env.MEASURE_API === "1")("measures seeded API reads", async () => {
  const { measure } = await import("./measure.js");
  await measure(app);
}, 120000);

afterAll(async () => {
  if (app) {
    await app.close();
    await (await import("../src/config/db.js")).pool.end();
  }
  await stopDatabase?.();
}, 30000);
it("backfills legacy users once and uses the configured password only on the first seed", async () => {
  const { pool } = await import("../src/config/db.js");
  await pool.query("CREATE DATABASE upgrade_test");
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = "/upgrade_test";
  const legacy = new postgres.Client({ connectionString: url.href });
  const run = (script: string, password: string) => execFileSync(
    process.execPath, ["--import", "tsx", "src/db/" + script + ".ts"],
    { env: { ...process.env, DATABASE_URL: url.href, ADMIN_EMAIL: "admin-fixture@example.test", ADMIN_INITIAL_PASSWORD: password }, stdio: "pipe" },
  );
  await legacy.connect();
  try {
    await legacy.query("CREATE TABLE schema_migrations (name text PRIMARY KEY)");
    for (const file of (await readdir("src/db/migrations")).sort().filter(f => f.endsWith(".sql") && f < "0006")) {
      await legacy.query(await readFile("src/db/migrations/" + file, "utf8"));
      await legacy.query("INSERT INTO schema_migrations VALUES ($1)", [file.slice(0, -4)]);
    }
    const insert = (email: string) => legacy.query(
      "INSERT INTO users(email, full_name, password_hash) VALUES ($1, 'Test', 'unused')", [email],
    );
    await insert("legacy@example.com");
    await legacy.query("INSERT INTO goals (user_id,scope,title,is_completed) SELECT id,'long_term','Existing',true FROM users");
    run("migrate", "");
    expect((await legacy.query("SELECT completion_percent,incomplete_reason FROM goals WHERE title='Existing'")).rows)
      .toEqual([{completion_percent:100,incomplete_reason:null}]);
    await insert("new@example.com");
    run("migrate", "");
    expect((await legacy.query("SELECT email_verified, token_version FROM users ORDER BY email")).rows)
      .toEqual([{ email_verified: true, token_version: 1 }, { email_verified: false, token_version: 1 }]);
    const initialPassword = randomBytes(24).toString("hex");
    run("seed", initialPassword);
    run("seed", "different-password");
    const { rows } = await legacy.query("SELECT password_hash FROM users WHERE role = 'admin'");
    expect(await argon2.verify(rows[0].password_hash, initialPassword)).toBe(true);
  } finally {
    await legacy.end();
  }
}, 30000);

it("reports Google availability publicly and returns 503 when disabled", async () => {
  const providers = () => data("GET", "/auth/providers", undefined, "");
  expect(await providers()).toEqual({ googleEnabled: true, googleClientId });
  const { env } = await import("../src/config/env.js");
  env.GOOGLE_CLIENT_ID = "";
  try {
    expect(await providers()).toEqual({ googleEnabled: false, googleClientId: null });
    const res = await googleLogin("short");
    expect(res.statusCode).toBe(503);
    expect(res.json().error).toEqual({
      code: "GOOGLE_AUTH_DISABLED", message: "Đăng nhập Google chưa được cấu hình.",
    });
  } finally {
    env.GOOGLE_CLIENT_ID = googleClientId;
  }
});

it("registers a Google user once with defaults and issues standard sessions", async () => {
  const credential = googleCredential();
  const sessions = await Promise.all([googleLogin(credential), googleLogin(credential)]);
  for (const res of sessions) {
    expect(res.statusCode, res.body).toBe(200);
    expect(res.cookies[0]).toMatchObject({ name: "refresh_token", httpOnly: true });
  }
  const { user, accessToken } = sessions[0].json().data;
  expect(user).toEqual({
    id: expect.any(String), email: "googleuser@example.com", fullName: "GoogleUser",
    role: "user", timezone: process.env.APP_TIMEZONE,
  });
  expect(sessions[1].json().data.user).toEqual(user);
  expect(await data("GET", "/auth/me", undefined, accessToken)).toEqual(user);
  const categories = await data("GET", "/categories", undefined, accessToken);
  expect(categories).toHaveLength(8);
  expect(categories.every((c: { isDefault: boolean }) => c.isDefault)).toBe(true);
  const { pool } = await import("../src/config/db.js");
  expect((await pool.query("SELECT email_verified, token_version FROM users WHERE id=$1", [user.id])).rows[0])
    .toEqual({ email_verified: true, token_version: 1 });
  expect((await pool.query("SELECT 1 FROM user_reflection_stats WHERE user_id=$1", [user.id])).rowCount).toBe(1);
  expect((await refresh(sessions[0].cookies[0].value)).statusCode).toBe(200);
  expect(fetchKeys).toHaveBeenCalledTimes(1);
});

it("verifies a local account once and invalidates its old credentials and sessions", async () => {
  const email = "google-link@example.com";
  const password = "original-password";
  const original = await call("POST", "/auth/register", { email, password, fullName: "Local Profile" }, "");
  const { user, accessToken } = original.json().data;
  expect(await data("GET", "/auth/me", undefined, accessToken)).toEqual(user);
  const credential = googleCredential({
    email: user.email.toUpperCase(), name: "Google Profile", iss: "accounts.google.com",
  });
  const sessions = await Promise.all([googleLogin(credential), googleLogin(credential)]);
  for (const res of sessions) {
    expect(res.statusCode).toBe(200);
    expect(res.json().data.user).toEqual(user);
    expect(app.jwt.decode(res.json().data.accessToken)).toMatchObject({ ver: 2 });
    expect(await data("GET", "/auth/me", undefined, res.json().data.accessToken)).toEqual(user);
  }
  expect((await call("GET", "/auth/me", undefined, accessToken)).statusCode).toBe(401);
  expect((await login(email, password)).statusCode).toBe(401);
  expect((await refresh(original.cookies[0].value)).statusCode).toBe(401);
});

it("rejects malformed credentials, invalid signatures and invalid Google claims", async () => {
  expect((await googleLogin("short")).statusCode).toBe(400);
  const valid = googleCredential();
  for (const credential of [
    "this is not a valid ID token", valid.split(".").slice(0, 2).join(".") + ".AA",
    googleCredential({}, { alg: "HS256", kid: googleJwk.kid }),
    googleCredential({}, { alg: "RS256", kid: "unknown" }),
    ...[{ exp: 1 }, { aud: "another-client" }, { iss: "another-issuer" },
      { email: "" }, { email_verified: false }, { email_verified: "true" }].map((claims) => googleCredential(claims)),
  ]) {
    const res = await googleLogin(credential);
    expect(res.statusCode, res.body).toBe(401);
    expect(res.cookies).toHaveLength(0);
  }
});

it("refreshes Google keys on rotation and honors the published or default cache lifetime", async () => {
  const { createGoogleTokenVerifier } = await import("../src/modules/auth/google.js");
  let kid = googleJwk.kid;
  let headers: Record<string, string> = { "Cache-Control": "public, max-age=10" };
  const fetchJwks = vi.fn(async () => Response.json({ keys: [{ ...googleJwk, kid }] }, { headers }));
  const verify = createGoogleTokenVerifier(fetchJwks);
  const credential = () => googleCredential({ name: "Test User" }, { alg: "RS256", kid });
  const start = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(start);
  try {
    await verify(credential());
    clock.mockReturnValue(start + 9999);
    await verify(credential());
    expect(fetchJwks).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(start + 10000);
    await verify(credential());
    expect(fetchJwks).toHaveBeenCalledTimes(2);

    kid = "rotated-key";
    headers = {};
    expect(await verify(credential())).toEqual({ email: "googleuser@example.com", fullName: "Test User" });
    expect(fetchJwks).toHaveBeenCalledTimes(3);
    clock.mockReturnValue(start + 10000 + 3599999);
    await verify(credential());
    expect(fetchJwks).toHaveBeenCalledTimes(3);
    clock.mockReturnValue(start + 10000 + 3600000);
    await verify(credential());
    expect(fetchJwks).toHaveBeenCalledTimes(4);
  } finally {
    clock.mockRestore();
  }
});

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
  expect(results.find((r) => r.statusCode === 200)!.json().data.user.role).toBe(
    "user",
  );
  const next = results.find((r) => r.statusCode === 200)!.cookies[0].value;
  expect((await session("refresh", next)).statusCode).toBe(401);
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
  await calendarOn("2026-02-01");
  const month = "2026-02";
  const budget = { month, categoryId: null, amountLimit: 100000 };
  await data("POST", "/budgets", budget);
  expect((await call("POST", "/budgets", budget)).json().error.code).toBe(
    "BUDGET_ALREADY_EXISTS",
  );
  await data("POST", "/budgets", { ...budget, categoryId: category });
  const q = {
    bankAccountId: account,
    description: "  Bữa sáng  ",
    categoryId: category,
    qrType: "static",
    modifiable: true,
    recipientBankBin: "970436",
    recipientAccount: "99999",
  };
  for (const change of [
    { description: "   " }, { description: undefined }, { amount: 0 },
    { qrType: "dynamic" }, { modifiable: false }, { originalDescription: "ORDER 123" },
  ]) {
    expect((await call("POST", "/transactions/qr-init", { ...q, ...change })).statusCode).toBe(400);
  }
  const qr = await data("POST", "/transactions/qr-init", q);
  expect(qr.transaction.description).toBe("Bữa sáng");
  expect(qr.finalDescription).toBe(qr.trackingCode);
  expect(qr.trackingCode).toMatch(/^SEVQR CT[A-F0-9]{8}$/);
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
  expect((await hook(key, { ...event, accountNumber: "012345" })).statusCode).toBe(200);
  expect(await data("GET", "/transactions/" + qr.transaction.id)).toMatchObject({ status: "pending" });
  event.accountNumber = "12 345";
  for (const r of await Promise.all([hook(key), hook(key)]))
    expect(r.json()).toEqual({ success: true });
  expect(await data("GET", "/transactions/" + qr.transaction.id)).toMatchObject(
    { status: "confirmed", amount: 80000, sepayTxId: 92705, description: "Bữa sáng", sepayReference: "FT0001" },
  );
  const stats = await data("GET", "/stats/overview?month=" + month);
  expect(stats).toMatchObject({
    totalSpent: 80000,
    totalIncome: 0,
    alertCount: { warning: 2, exceeded: 0 },
  });
  expect(stats.dailyTrend[0]).toEqual({ date: "2026-02-01", total: 80000 });
  expect(stats.byCategory[0].percent).toBe(100);
  const fallback = { ...event, accountNumber: "12345", id: 92706, content: "khác", referenceCode: "FT0002" };
  await Promise.all([hook(key, fallback), hook(key, fallback)]);
  const page = await call(
    "GET",
    "/transactions?month=" + month + "&status=confirmed&direction=out&limit=1",
  );
  expect(page.json().meta).toEqual({ page: 1, limit: 1, total: 2, dailyTotals: {"2026-02-01":160000} });
  expect(
    (await data("GET", "/budgets?month=" + month)).overall.alertLevel,
  ).toBe("exceeded");
  for (const qrType of ["static", "dynamic"]) {
    const manual = await data("POST", "/transactions/qr-init", {
      ...q,
      qrType,
      originalDescription: "ORDER 123",
      amount: 10,
      description: "Bữa trưa " + qrType,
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
          confirm ? { amount: 10, referenceCode: " REF-TEST-01 " } : undefined,
        )
      ).status,
    ).toBe(confirm ? "confirmed" : "cancelled");
  }
  const ledger = await call("GET", "/transactions?search=" + encodeURIComponent("Bữa trưa"));
  expect(ledger.json().meta.total).toBe(1);
  expect(ledger.json().data[0]).toMatchObject({ description: "Bữa trưa static", sepayReference: "REF-TEST-01" });
  expect(await data("GET", "/transactions?search=FT0001")).toHaveLength(1);
  for (const [i, order] of ["bank-first", "user-first", "late-tracking"].entries()) {
    const tracked = order === "late-tracking";
    const init = await data("POST", "/transactions/qr-init", {
      ...q, description: order, modifiable: tracked,
      ...(tracked ? {} : { amount: 1234, originalDescription: "ORDER-ID" }),
    });
    const payment = {
      ...event, id: 93100 + i, accountNumber: "12345", transferAmount: 1234,
      content: init.finalDescription, referenceCode: "REF-" + order,
    };
    if (i === 0) await hook(key, payment);
    await data("PATCH", "/transactions/" + init.transaction.id + "/confirm", {
      amount: 1234, referenceCode: tracked ? undefined : payment.referenceCode,
    });
    await hook(key, payment);
    const results = await data("GET", "/transactions?search=" + payment.referenceCode);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      id: init.transaction.id, sepayTxId: payment.id, description: order, status: "confirmed",
    });
  }
});
it("enforces concurrent daily caps and recalculates bonuses after deletions", async () => {
  const setDay = await calendarOn("2026-12-01");
  const logDate = "2026-12-03";
  const add = (type: string, date = logDate) =>
    call("POST", "/reflections", {
      type,
      logDate: date,
      content: "Entry",
      ...(type === "bad" ? { improvementPlan: "Cải thiện lần sau" } : {}),
    });
  for (const date of ["2026-12-01", "2026-12-02"]) {
    setDay(date);
    await add("good", date);
  }
  setDay(logDate);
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
  const past = "/reflections/" + second.good[0].id;
  expect((await call("DELETE", past)).statusCode).toBe(403);
  expect((await call("PATCH", past, {content:"Sửa"})).statusCode).toBe(403);
  expect((await add("good","2026-12-02")).statusCode).toBe(403);
  expect((await add("good","2026-12-04")).statusCode).toBe(403);
  for (const item of journal.good) await data("DELETE", "/reflections/" + item.id);
  expect((await data("GET", "/reflections?date=" + logDate)).stats)
    .toMatchObject({ currentStreak: 2, longestStreak: 2 });
});
it("scopes goal hierarchy and summary to the owner and selected period", async () => {
  await calendarOn("2026-12-08");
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
  const path = "/goals/" + child.id + "/toggle";
  for (const body of [{completionPercent:-1},{completionPercent:101},{completionPercent:1.2},
    {completionPercent:30,isCompleted:true},{completionPercent:50,incompleteReason:"  "},{isCompleted:false}])
    expect((await call("PATCH", path, body)).statusCode).toBeGreaterThanOrEqual(400);
  expect(await data("PATCH",path,{completionPercent:65,incompleteReason:"  Chưa đủ thời gian  "}))
    .toMatchObject({completionPercent:65,incompleteReason:"Chưa đủ thời gian",isCompleted:false,completedAt:null});
  expect((await data("GET", "/goals/summary?date=2026-12-08")).daily)
    .toMatchObject({completed:0,percent:65,rated:1,missed:0});
  expect(
    (
      await data("PATCH", "/goals/" + child.id + "/toggle", {
        isCompleted: true,
      })
    ).completedAt,
  ).toBeTruthy();
  expect(await data("GET", "/goals/summary?date=2026-12-08")).toEqual({
    daily: { completed: 1, total: 1, percent:100, rated:1, missed:0 },
    monthly: { completed: 0, total: 0, percent:0 },
    longTerm: { completed: 0, total: 1, percent:0 },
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

it("rejects new links to completed and failed parents but keeps existing links", async () => {
  await calendarOn("2034-08-10");
  const plan = await data("POST", "/goals", {scope:"long_term",title:"Đọc 12 cuốn"}, other);
  const month = {scope:"monthly",periodKey:"2034-08",title:"Đọc 1 cuốn",parentId:plan.id};
  const milestone = await data("POST", "/goals", month, other);
  const daily = {scope:"daily",periodKey:"2034-08-10",title:"Đọc 10 trang"};
  const link = {parentId:milestone.id};
  const linked = await data("POST", "/goals", {...daily,...link}, other);
  const free = await data("POST", "/goals", daily, other);
  const score = (id:string, completionPercent:number) => data("PATCH", "/goals/"+id+"/toggle",
    {completionPercent,incompleteReason:"Thiếu thời gian"}, other);
  for (const percent of [100,0]) {
    await score(milestone.id,percent);
    expect((await call("POST","/goals",{...daily,...link},other)).json().error.code).toBe("INVALID_PARENT");
    expect((await call("PATCH","/goals/"+free.id,link,other)).json().error.code).toBe("INVALID_PARENT");
    expect(await data("PATCH","/goals/"+linked.id,{...link,title:"Đọc "+percent},other)).toMatchObject(link);
  }
  await score(milestone.id,60);
  expect(await data("PATCH","/goals/"+free.id,link,other)).toMatchObject(link);
  await score(plan.id,0);
  expect((await call("POST","/goals",month,other)).json().error.code).toBe("INVALID_PARENT");
  expect((await data("PATCH","/goals/"+linked.id,{parentId:null},other)).parentId).toBeNull();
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
  await calendarOn("2026-03-31");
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
  await calendarOn("2026-11-02");
  const missingPlan = await call("POST", "/reflections", {
    type: "bad",
    logDate: "2026-11-02",
    content: "Entry",
  });
  expect(missingPlan.statusCode).toBe(422);
  expect(missingPlan.json().error.code).toBe("IMPROVEMENT_PLAN_REQUIRED");
  const entry = await data("POST", "/reflections", {
    type: "bad",
    logDate: "2026-11-02",
    content: "Entry",
    improvementPlan: "Ngủ sớm hơn",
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

const login = (email: string, password: string) =>
  call("POST", "/auth/login", { email, password }, "");
const refresh = (value: string) =>
  app.inject({
    method: "POST",
    url: "/api/v1/auth/refresh",
    remoteAddress: clientAddress,
    cookies: { refresh_token: value },
  });

it("locks the seeded admin password and restricts all admin routes", async () => {
  const session = (await login("admin", "TestFixturePass123!")).json().data;
  const { user, accessToken } = session;
  expect(user).toMatchObject({
    fullName: "Quản trị viên",
    email: "admin-fixture@example.test",
    role: "admin",
  });
  expect(await data("GET", "/auth/me", undefined, accessToken)).toEqual(user);
  expect(await data("GET", "/categories", undefined, accessToken)).toHaveLength(
    8,
  );
  const locked = await call(
    "POST",
    "/auth/change-password",
    {
      currentPassword: "incorrect",
      newPassword: "x",
    },
    accessToken,
  );
  expect(locked.statusCode).toBe(403);
  expect(locked.json().error).toEqual({
    code: "ADMIN_PASSWORD_LOCKED",
    message:
      "Tài khoản quản trị mặc định không được phép tự thay đổi mật khẩu.",
  });
  const reset = "/admin/users/" + user.id + "/reset-password";
  expect(
    (await call("POST", reset, { newPassword: "new-password" }, accessToken))
      .statusCode,
  ).toBe(403);
  for (const auth of ["", token]) {
    for (const res of [
      await call("GET", "/admin/users", undefined, auth),
      await call("GET", "/admin/reset-requests", undefined, auth),
      await call(
        "PATCH",
        "/admin/users/" + user.id + "/lock",
        { isLocked: true },
        auth,
      ),
      await call("POST", reset, { newPassword: "new-password" }, auth),
    ]) {
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    }
  }
});

it("changes a regular user's password and keeps only the caller's refresh session", async () => {
  const email = "change@example.com";
  const currentPassword = "first-password",
    newPassword = "second-password";
  const first = await call(
    "POST",
    "/auth/register",
    { email, fullName: "Change", password: currentPassword },
    "",
  );
  const session = await login(email, currentPassword);
  const access = session.json().data.accessToken;
  expect(
    (
      await call(
        "POST",
        "/auth/change-password",
        { currentPassword: "wrong", newPassword },
        access,
      )
    ).statusCode,
  ).toBe(401);
  expect(
    (
      await call(
        "POST",
        "/auth/change-password",
        { currentPassword, newPassword: "short" },
        access,
      )
    ).statusCode,
  ).toBe(400);
  const changed = await app.inject({
    method: "POST",
    url: "/api/v1/auth/change-password",
    headers: { authorization: "Bearer " + access },
    cookies: { refresh_token: session.cookies[0].value },
    payload: { currentPassword, newPassword },
  });
  expect(changed.json().data).toEqual({ ok: true });
  expect((await call("GET", "/auth/me", undefined, access)).statusCode).toBe(401);
  const rotated = await refresh(session.cookies[0].value);
  expect(rotated.statusCode).toBe(200);
  expect(app.jwt.decode(rotated.json().data.accessToken)).toMatchObject({ ver: 2 });
  expect((await refresh(first.cookies[0].value)).statusCode).toBe(401);
  expect((await refresh(rotated.cookies[0].value)).statusCode).toBe(401);
  expect((await login(email, currentPassword)).statusCode).toBe(401);
  expect((await login(email, newPassword)).statusCode).toBe(200);
});

it("deduplicates forgot-password requests and atomically resolves them on admin reset", async () => {
  const email = "reset@example.com",
    note = "Xin cấp lại mật khẩu";
  const registered = await call(
    "POST",
    "/auth/register",
    {
      email,
      fullName: "Reset Tester",
      password: "first-password",
    },
    "",
  );
  const userId = registered.json().data.user.id;
  const secondSession = await login(email, "first-password");
  await data("GET", "/auth/me", undefined, secondSession.json().data.accessToken);
  const admin = (await login("admin-fixture@example.test", "TestFixturePass123!")).json()
    .data;
  const forgot = (address: string) =>
    data("POST", "/auth/forgot-password", { email: address, note }, "");
  const responses = await Promise.all([
    forgot(email.toUpperCase()),
    forgot(email),
    forgot("missing@example.com"),
    forgot(admin.user.email),
  ]);
  for (const response of responses)
    expect(response).toEqual({
      ok: true,
      message: "Yêu cầu cấp lại mật khẩu đã được gửi tới quản trị viên.",
    });
  const search = () =>
    data(
      "GET",
      "/admin/users?search=RESET%40EXAMPLE",
      undefined,
      admin.accessToken,
    );
  expect(await search()).toEqual([
    expect.objectContaining({
      id: userId,
      email,
      role: "user",
      pendingReset: true,
    }),
  ]);
  const list = () =>
    data("GET", "/admin/reset-requests", undefined, admin.accessToken);
  const pending = await list();
  expect(pending).toEqual([
    expect.objectContaining({
      userId,
      email,
      fullName: "Reset Tester",
      note,
      status: "pending",
      resolvedAt: null,
    }),
  ]);
  const resetPath = "/admin/users/" + userId + "/reset-password";
  expect(
    (await call("POST", resetPath, { newPassword: "short" }, admin.accessToken))
      .statusCode,
  ).toBe(400);
  expect(
    await data(
      "POST",
      resetPath,
      { newPassword: "admin-issued-password" },
      admin.accessToken,
    ),
  ).toEqual({ ok: true, userId });
  expect(await list()).toEqual([
    { ...pending[0], status: "resolved", resolvedAt: expect.any(String) },
  ]);
  expect((await search())[0].pendingReset).toBe(false);
  const { pool } = await import("../src/config/db.js");
  expect(
    (
      await pool.query(
        "SELECT resolved_by FROM password_reset_requests WHERE id=$1",
        [pending[0].id],
      )
    ).rows[0].resolved_by,
  ).toBe(admin.user.id);
  for (const session of [registered, secondSession]) {
    expect((await call("GET", "/auth/me", undefined, session.json().data.accessToken)).statusCode).toBe(401);
    expect((await refresh(session.cookies[0].value)).statusCode).toBe(401);
  }
  expect((await login(email, "first-password")).statusCode).toBe(401);
  expect((await login(email, "admin-issued-password")).statusCode).toBe(200);
  await forgot(email);
  expect((await list()).map((r: { status: string }) => r.status)).toEqual([
    "pending",
    "resolved",
  ]);
  const resetPage = async (query: string) =>
    call("GET", "/admin/reset-requests" + query, undefined, admin.accessToken);
  expect((await resetPage("")).json().meta).toEqual({ page: 1, limit: 20, total: 2 });
  expect((await resetPage("?page=2&limit=1")).json()).toMatchObject({
    data: [{ id: pending[0].id }], meta: { page: 2, limit: 1, total: 2 },
  });
  expect((await resetPage("?page=3&limit=1")).json().data).toEqual([]);
  for (const query of ["?limit=51", "?page=0", "?unknown=1"])
    expect((await resetPage(query)).statusCode).toBe(400);
});

it("paginates literal email matches with pending resets first, then newest users", async () => {
  const { pool } = await import("../src/config/db.js");
  const emails = ["old@page.test", "middle@page.test", "new%_@page.test"];
  for (const [i, email] of [...emails, "newXY@elsewhere.test"].entries()) {
    await pool.query(
      "INSERT INTO users (email, full_name, password_hash, created_at) VALUES ($1, $2, $3, $4)",
      [email, "page.test", "unused", new Date(Date.UTC(2026, 0, i + 1))],
    );
  }
  await data("POST", "/auth/forgot-password", { email: emails[0] }, "");
  const admin = (await login("admin", "TestFixturePass123!")).json().data.accessToken;
  const list = async (query: string) => {
    const res = await call("GET", "/admin/users?" + query, undefined, admin);
    expect(res.statusCode, res.body).toBe(200);
    return res.json();
  };
  const row = (email: string, pendingReset: boolean) => ({
    id: expect.any(String),
    email,
    fullName: "page.test",
    role: "user",
    isLocked: false,
    createdAt: expect.any(String),
    pendingReset,
  });
  expect(await list("search=PAGE.TES&limit=2")).toEqual({
    success: true,
    data: [row(emails[0], true), row(emails[2], false)],
    meta: { page: 1, limit: 2, total: 3 },
  });
  expect(await list("search=page.tes&limit=2&page=2")).toMatchObject({
    data: [row(emails[1], false)],
    meta: { page: 2, limit: 2, total: 3 },
  });
  expect(await list("search=page.tes&limit=2&page=3")).toMatchObject({
    data: [],
    meta: { page: 3, limit: 2, total: 3 },
  });
  for (const search of ["%", "_"]) {
    expect(await list("search=" + encodeURIComponent(search))).toMatchObject({
      data: [row(emails[2], false)],
      meta: { page: 1, limit: 15, total: 1 },
    });
  }
  for (const invalid of ["page=0", "limit=0", "limit=51", "page=1.5"]) {
    const res = await call("GET", "/admin/users?" + invalid, undefined, admin);
    expect(res.statusCode).toBe(400);
  }
});

it("blocks login, refresh and existing access tokens while locked, and keeps old refresh tokens revoked after unlock", async () => {
  const email = "lock-test@example.com";
  const password = "correct-password";
  const first = await call(
    "POST",
    "/auth/register",
    { email, password, fullName: "Lock Test" },
    "",
  );
  const second = await login(email, password);
  const { user, accessToken } = first.json().data;
  const admin = (await login("admin", "TestFixturePass123!")).json().data;
  const path = "/admin/users/" + user.id + "/lock";
  const setLock = (isLocked: boolean) =>
    data("PATCH", path, { isLocked }, admin.accessToken);
  expect((await data("GET", "/auth/me", undefined, accessToken)).id).toBe(user.id);
  expect(await setLock(true)).toEqual({
    ok: true, userId: user.id, isLocked: true,
  });
  const matches = await data(
    "GET", "/admin/users?search=lock-test", undefined, admin.accessToken,
  );
  expect(matches).toEqual([expect.objectContaining({ id: user.id, isLocked: true })]);
  for (const res of [
    await login(email, password),
    await googleLogin(googleCredential({ email })),
    await call("GET", "/auth/me", undefined, accessToken),
    await call("GET", "/categories", undefined, accessToken),
  ]) {
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toEqual({
      code: "ACCOUNT_LOCKED",
      message: "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.",
    });
  }
  expect((await refresh(first.cookies[0].value)).statusCode).toBe(401);
  expect(await setLock(false)).toEqual({
    ok: true, userId: user.id, isLocked: false,
  });
  expect((await data("GET", "/auth/me", undefined, accessToken)).id).toBe(user.id);
  for (const session of [first, second])
    expect((await refresh(session.cookies[0].value)).statusCode).toBe(401);
  const fresh = await login(email, password);
  expect(fresh.statusCode).toBe(200);
  expect((await refresh(fresh.cookies[0].value)).statusCode).toBe(200);
  const denied = await call(
    "PATCH",
    "/admin/users/" + admin.user.id + "/lock",
    { isLocked: true },
    admin.accessToken,
  );
  expect(denied.statusCode).toBe(403);
  expect(denied.json().error.message).toBe("Không thể khóa tài khoản quản trị viên.");
});

it("links a bank by code alone and prevents duplicate empty accounts per user and bank", async () => {
  const bank = { bankCode: "ICB" };
  const linked = await data("POST", "/banks/accounts", bank);
  expect(linked).toMatchObject({
    ...bank,
    accountNumber: "",
    accountHolder: "",
  });
  const duplicate = await call("POST", "/banks/accounts", {
    ...bank,
    accountNumber: "",
    accountHolder: "",
  });
  expect(duplicate.statusCode).toBe(409);
  await data("PATCH", "/banks/accounts/" + linked.id, { sepayEnabled: true });
  expect(
    await data("POST", "/transactions/qr-init", {
      bankAccountId: linked.id,
      description: "Chi cá nhân",
      categoryId: category,
      qrType: "static",
      modifiable: true,
      recipientBankBin: "970436",
      recipientAccount: "99999",
    }),
  ).toMatchObject({
    trackingCode: expect.stringMatching(/^SEVQR CT[A-F0-9]{8}$/),
    willAutoConfirmBySePay: true,
  });
  expect(await data("POST", "/banks/accounts", bank, other)).toMatchObject({
    ...bank,
    accountNumber: "",
  });
});

it("applies the public auth rate limit to forgot-password requests", async () => {
  const forgot = (client = "192.0.2.60", earlierHop = "192.0.2.61") =>
    app.inject({
      method: "POST",
      url: "/api/v1/auth/forgot-password",
      remoteAddress: "192.0.2.50",
      headers: { "x-forwarded-for": earlierHop + ", " + client },
      payload: { email: "unknown@example.com" },
    });
  for (let i = 0; i < Number(process.env.RATE_LIMIT_AUTH_MAX); i++) {
    expect((await forgot()).statusCode).toBe(200);
  }
  expect((await forgot("192.0.2.60", "192.0.2.62")).statusCode).toBe(429);
  expect((await forgot("192.0.2.63")).statusCode).toBe(200);
  const google = await app.inject({
    method: "POST",
    url: "/api/v1/auth/google",
    remoteAddress: "192.0.2.50",
    headers: { "x-forwarded-for": "192.0.2.60" },
    payload: { credential: googleCredential() },
  });
  expect(google.statusCode).toBe(429);
});

it("limits failed logins per normalized email, resetting on success and after 15 minutes", async () => {
  const email = "limiter@example.com", password = "correct-password";
  await data("POST", "/auth/register", { email, password, fullName: "Limiter" }, "");
  for (let i = 0; i < 3; i++)
    expect((await login(email, "incorrect")).statusCode).toBe(401);
  expect((await login(email, password)).statusCode).toBe(200);
  for (let i = 0; i < 10; i++) {
    const attempt = await app.inject({
      method: "POST", url: "/api/v1/auth/login", remoteAddress: "192.0.2." + (100 + i),
      payload: { email: i % 2 ? email : email.toUpperCase(), password: "incorrect" },
    });
    expect(attempt.statusCode).toBe(401);
  }
  const blocked = await login(email, password);
  expect(blocked.statusCode).toBe(429);
  expect(blocked.json().error.code).toBe("TOO_MANY_REQUESTS");
  const verify = vi.spyOn(argon2, "verify");
  try {
    expect((await login("absent@example.com", password)).statusCode).toBe(401);
    expect(verify).toHaveBeenCalledWith(expect.stringMatching(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/), password);
  } finally {
    verify.mockRestore();
  }
  const afterWindow = Date.now() + 15 * 60_000;
  const clock = vi.spyOn(Date, "now").mockReturnValue(afterWindow);
  try {
    expect((await login(email, password)).statusCode).toBe(200);
  } finally {
    clock.mockRestore();
  }
});

it("requires an allowed origin or same-origin fetch metadata for production refresh and logout cookies", async () => {
  const { env } = await import("../src/config/env.js");
  const originalEnv = env.NODE_ENV;
  const session = await login("other@example.com", "correct-password");
  let cookie = "refresh_token=" + session.cookies[0].value;
  const request = (route: string, headers: Record<string, string>, method: HTTPMethods = "POST") =>
    app.inject({ method, url: "/api/v1/auth/" + route, headers, remoteAddress: clientAddress });
  try {
    env.NODE_ENV = "production";
    for (const route of ["refresh", "logout"]) {
      const rejected: Record<string, string>[] = [
        { cookie }, { cookie, "sec-fetch-site": "same-site" }, { cookie, "sec-fetch-site": "cross-site" },
        { cookie, origin: "" }, { cookie, origin: "https://other.example", "sec-fetch-site": "same-origin" },
      ];
      for (const headers of rejected)
        expect((await request(route, headers)).statusCode).toBe(403);
      for (const method of ["PUT", "PATCH", "DELETE"] as const)
        expect((await request(route, { cookie }, method)).statusCode).toBe(403);
    }
    expect((await request("refresh", {})).statusCode).toBe(401);
    expect((await request("logout", {})).statusCode).toBe(200);
    const rotated = await request("refresh", { cookie, origin: env.FRONTEND_URL[0] });
    expect(rotated.statusCode).toBe(200);
    cookie = "refresh_token=" + rotated.cookies[0].value;
    expect((await request("logout", { cookie, "sec-fetch-site": "same-origin" })).statusCode).toBe(200);
  } finally {
    env.NODE_ENV = originalEnv;
  }
});

it("searches transaction descriptions for literal backslashes, percent signs and underscores", async () => {
  const create = (description: string) => data("POST", "/transactions", { categoryId: category, amount: 1, description });
  const literal = await create("receipt\\%_");
  const plain = await create("receipt123");
  for (const search of ["\\", "%", "_"]) {
    const rows = await data("GET", "/transactions?search=" + encodeURIComponent(search));
    expect(rows.map((row: { id: string }) => row.id)).toContain(literal.id);
    expect(rows.map((row: { id: string }) => row.id)).not.toContain(plain.id);
  }
});

it("only settles recent pending QR codes and supports legacy codes and unnumbered accounts", async () => {
  await calendarOn("2026-01-02");
  const { pool } = await import("../src/config/db.js");
  const user = await data("GET", "/auth/me");
  const unnumbered = await data("POST", "/banks/accounts", { bankCode: "STB", sepayEnabled: true });
  const cases = [
    { suffix: "ABCD12", age: 71, status: "pending", bankId: null, settles: true },
    { suffix: "ABCD123", age: 0, status: "pending", bankId: unnumbered.id, settles: true },
    { suffix: "ABCD1234", age: 73, status: "pending", bankId: null, settles: false },
    { suffix: "ABCD1235", age: 0, status: "confirmed", bankId: null, settles: false },
    { suffix: "ABCD1236", age: 0, status: "cancelled", bankId: null, settles: false },
  ];
  for (const [i, item] of cases.entries()) {
    const code = "SEVQR CT" + item.suffix;
    const { rows: [row] } = await pool.query(
      "INSERT INTO transactions(user_id, bank_account_id, amount, source, status, tracking_code, created_at) " +
      "VALUES ($1, $2, 0, 'qr_static', $3, $4, now() - $5 * interval '1 hour') RETURNING id",
      [user.id, item.bankId, item.status, code, item.age],
    );
    const id = 93000 + i;
    const res = await app.inject({
      method: "POST", url: "/api/webhooks/sepay", remoteAddress: clientAddress,
      headers: { authorization: "Apikey " + process.env.SEPAY_WEBHOOK_API_KEY },
      payload: { id, accountNumber: "000123", gateway: "STB", transferType: "out", transferAmount: 123,
        transactionDate: "2026-01-02 01:00:00", description: code.toLowerCase() },
    });
    expect(res.json()).toEqual({ success: true });
    expect(await data("GET", "/transactions/" + row.id)).toMatchObject({
      status: item.settles ? "confirmed" : item.status, sepayTxId: item.settles ? id : null,
    });
  }
});

it("avoids extra database round-trips on warm reads and budget writes", async () => {
  const month = "2040-04";
  await data("GET", "/auth/me", undefined, other);
  const query = vi.spyOn(postgres.Client.prototype, "query");
  try {
    const [category] = await data("GET", "/categories", undefined, other);
    expect(query).toHaveBeenCalledTimes(1);
    query.mockClear();
    await data("GET", "/banks/accounts", undefined, other);
    expect(query).toHaveBeenCalledTimes(1);
    query.mockClear();
    const budget = await data("POST", "/budgets", {
      month, categoryId: category.id, amountLimit: 500, autoRenew: false,
    }, other);
    expect(query).toHaveBeenCalledTimes(1);
    query.mockClear();
    await data("PATCH", "/budgets/" + budget.id, { amountLimit: 600 }, other);
    expect(query).toHaveBeenCalledTimes(1);

    const overview = "/stats/overview?month=" + month;
    await data("GET", overview, undefined, other);
    query.mockClear();
    await data("GET", "/auth/me", undefined, other);
    await data("GET", "/budgets?month=" + month, undefined, other);
    await data("GET", overview, undefined, other);
    expect(query).not.toHaveBeenCalled();
  } finally {
    query.mockRestore();
  }
});

it("refreshes warmed stats, budgets and expense lists immediately after committed writes", async () => {
  await calendarOn("2027-01-01");
  const month = "2027-01",
    nextMonth = "2027-02";
  const stats = (m: string) => data("GET", "/stats/overview?month=" + m);
  const budgets = () => data("GET", "/budgets?month=" + month);
  await data("POST", "/budgets", {
    month,
    categoryId: null,
    amountLimit: 1000,
  });
  expect((await budgets()).overall.spentAmount).toBe(0);
  expect((await stats(month)).totalSpent).toBe(0);
  expect((await stats(nextMonth)).previousMonthSpent).toBe(0);
  const expense = await data("POST", "/transactions", {
    categoryId: category,
    amount: 125,
    description: "Lunch",
    transactionDate: month + "-02T12:00:00Z",
  });
  expect((await budgets()).overall.spentAmount).toBe(125);
  expect(await stats(month)).toMatchObject({
    totalSpent: 125,
    overallBudget: { spentAmount: 125 },
  });
  expect((await stats(nextMonth)).previousMonthSpent).toBe(125);
  expect(
    await data("GET", "/transactions?direction=out&month=" + month),
  ).toEqual([expense]);

  await data("PATCH", "/transactions/" + expense.id, { amount: 250 });
  expect((await budgets()).overall.spentAmount).toBe(250);
  expect((await stats(month)).totalSpent).toBe(250);
  expect((await stats(nextMonth)).previousMonthSpent).toBe(250);
});

it("renews only eligible budgets and keeps explicitly managed months intact", async () => {
  const month = "2031-12";
  const january = "/budgets?month=2032-01";
  const overall = await data("POST", "/budgets", {
    month, categoryId: null, amountLimit: 5000, warnThreshold: 65,
  });
  expect(overall.autoRenew).toBe(true);
  const excluded = await data("POST", "/budgets", {
    month, categoryId: category, amountLimit: 900, autoRenew: false,
  });
  expect(excluded.autoRenew).toBe(false);
  const [, second] = await data("GET", "/categories");
  await data("POST", "/budgets", {
    month, categoryId: second.id, amountLimit: 700, warnThreshold: 55,
  });
  const overview = await data("GET", "/stats/overview?month=2032-01");
  expect(overview.overallBudget).toMatchObject({
    month: "2032-01", categoryId: null, amountLimit: 5000, warnThreshold: 65, autoRenew: true,
  });
  expect(overview.overallBudget.id).not.toBe(overall.id);
  expect(overview.categoryBudgets).toEqual([expect.objectContaining({
    categoryId: second.id, amountLimit: 700, warnThreshold: 55, autoRenew: true,
  })]);
  expect(await data("GET", january)).toMatchObject({
    overall: overview.overallBudget, byCategory: overview.categoryBudgets,
  });
  await data("PATCH", "/budgets/" + overview.overallBudget.id, { autoRenew: false });
  const march = await data("GET", "/budgets?month=2032-03");
  expect(march.overall).toBeNull();
  expect(march.byCategory).toHaveLength(1);
  expect(march.byCategory[0].categoryId).toBe(second.id);

  const manual = await data("POST", "/budgets", {
    month: "2032-02", categoryId: null, amountLimit: 123,
  });
  const february = "/budgets?month=2032-02";
  expect(await data("GET", february)).toMatchObject({ overall: manual, byCategory: [] });
  await data("DELETE", "/budgets/" + manual.id);
  expect(await data("GET", february)).toMatchObject({ overall: null, byCategory: [] });
  await data("DELETE", "/budgets/" + overview.categoryBudgets[0].id);
  await data("DELETE", "/budgets/" + overview.overallBudget.id);
  expect(await data("GET", january)).toMatchObject({ overall: null, byCategory: [] });
  expect(await data("GET", january, undefined, other)).toMatchObject({ overall: null, byCategory: [] });
});

it("tracks a minimum budget on a user's Tiết kiệm category and renews it next month", async () => {
  const month = "2033-12";
  const savings = await data("POST", "/categories", {
    name: "Tiết kiệm", icon: "wallet", color: "#228855",
  });
  const target = await data("POST", "/budgets", {
    month, categoryId: savings.id, amountLimit: 1000, budgetType: "min", autoRenew: true,
  });
  expect(target).toMatchObject({
    budgetType: "min", categoryName: "Tiết kiệm", alertLevel: "warning",
    spentAmount: 0, remainingAmount: 1000, percentUsed: 0,
  });
  const overview = () => data("GET", "/stats/overview?month=" + month);
  expect(await overview()).toMatchObject({
    categoryBudgets: [target], alertCount: { warning: 1, exceeded: 0 },
  });
  const contribute = (amount: number) => data("POST", "/transactions", {
    categoryId: savings.id, amount, description: "Tiết kiệm",
    transactionDate: month + "-07T12:00:00+07:00",
  });
  const summary = "/budgets?month=" + month;
  await contribute(900);
  expect((await data("GET", summary)).byCategory).toMatchObject([{
    budgetType: "min", alertLevel: "warning", remainingAmount: 100, percentUsed: 90,
  }]);
  await contribute(100);
  expect(await overview()).toMatchObject({
    categoryBudgets: [{ budgetType: "min", alertLevel: "safe", remainingAmount: 0, percentUsed: 100 }],
    alertCount: { warning: 0, exceeded: 0 },
  });
  await contribute(50);
  expect((await data("GET", summary)).byCategory).toMatchObject([{
    budgetType: "min", alertLevel: "safe", remainingAmount: -50, percentUsed: 105,
  }]);
  expect((await data("GET", summary, undefined, other)).byCategory).toEqual([]);

  const next = await data("GET", "/budgets?month=2034-01");
  expect(next.byCategory).toMatchObject([{
    month: "2034-01", categoryId: savings.id, amountLimit: 1000, autoRenew: true,
    budgetType: "min", alertLevel: "warning", spentAmount: 0, remainingAmount: 1000,
  }]);
  expect(next.byCategory[0].id).not.toBe(target.id);
});

it("defaults to max, accepts budget type changes, and rejects invalid types", async () => {
  const values = { month: "2035-01", categoryId: null, amountLimit: 100 };
  expect((await call("POST", "/budgets", { ...values, budgetType: "other" })).statusCode).toBe(400);
  const budget = await data("POST", "/budgets", values);
  expect(budget).toMatchObject({ budgetType: "max", alertLevel: "safe" });
  const path = "/budgets/" + budget.id;
  expect(await data("PATCH", path, { budgetType: "min" })).toMatchObject({
    budgetType: "min", alertLevel: "warning",
  });
  expect((await call("PATCH", path, { budgetType: "other" })).statusCode).toBe(400);
  expect(await data("PATCH", path, { amountLimit: 200 })).toMatchObject({
    budgetType: "min", amountLimit: 200,
  });
  expect(await data("PATCH", path, { budgetType: "max" })).toMatchObject({
    budgetType: "max", alertLevel: "safe",
  });
});

it("keeps day, category, previous month and uncategorized totals consistent in local time", async () => {
  const month = "2044-02";
  const path = "/stats/overview?month=" + month;
  const categoryId = (await data("GET", "/categories", undefined, other))[0].id;
  const { pool } = await import("../src/config/db.js");
  const { invalidate } = await import("../src/config/cache.js");
  const user = (await data("GET", "/auth/me", undefined, other)).id;
  await pool.query(`
    INSERT INTO transactions(user_id,category_id,amount,direction,transaction_date,source,status)
    VALUES ($1,$2,11,'out','2044-01-31 16:59:59Z','manual','confirmed'),
           ($1,$2,23,'out','2044-01-31 17:00:00Z','manual','confirmed'),
           ($1,NULL,31,'out','2044-02-29 16:59:59Z','manual','confirmed'),
           ($1,$2,37,'out','2044-02-29 17:00:00Z','manual','confirmed'),
           ($1,NULL,41,'in','2044-02-01 00:00:01Z','manual','confirmed'),
           ($1,NULL,43,'out','2044-02-01 00:00:02Z','manual','pending')`, [user, categoryId]);
  invalidate(user);
  const stats = await data("GET", path, undefined, other);
  expect(stats).toMatchObject({
    totalSpent: 54, totalIncome: 41, previousMonthSpent: 11,
    byCategory: [{ categoryId: null, total: 31 }, { categoryId, total: 23 }],
  });
  expect(stats.dailyTrend).toHaveLength(29);
  expect(stats.dailyTrend[0]).toEqual({date: "2044-02-01", total: 23});
  expect(stats.dailyTrend[1].total).toBe(0);
  expect(stats.dailyTrend.at(-1)).toEqual({date: "2044-02-29", total: 31});
  const recent = "/transactions?direction=out&month=" + month + "&limit=2";
  const listed = (await call("GET", recent, undefined, other)).json();
  expect(listed.meta.total).toBe(3);
  const trace = vi.spyOn(pool,"query");
  try {
    const compact = (await call("GET", recent + "&includeTotal=false", undefined, other)).json();
    expect(compact.data).toEqual(listed.data);
    expect(compact.meta).toBeUndefined();
    expect(trace).toHaveBeenCalledTimes(1);
  } finally { trace.mockRestore(); }
});

it("locks old months on both sides of edits and totals filtered days across pages in Vietnam time", async () => {
  const setDay = await calendarOn("2046-12-31");
  const cat = await data("POST","/categories",{name:"Kỳ khóa", color:"#123456",icon:"tag"});
  const spend = (when:string, amount:number) => ({
    description:"Ngày chốt",categoryId:cat.id,transactionDate:when,amount,
  });
  const old = await data("POST","/transactions",spend("2046-11-30T16:59:59Z", 99));
  const plan = await data("POST","/goals",{scope:"long_term",title:"Kế hoạch năm"});
  const values = {scope:"monthly",title:"Tháng 11",periodKey:"2046-11",parentId:plan.id};
  const goal = await data("POST","/goals",values);
  setDay("2047-01-01");
  const blocked = async (method: HTTPMethods, path:string, body?:object) => {
    const result = await call(method,path,body);
    expect(result.statusCode,result.body).toBe(403);
    expect(result.json().error.code).toBe("PERIOD_LOCKED");
  };
  await blocked("POST","/transactions",spend("2046-11-30T16:59:59Z",1));
  await blocked("PATCH","/transactions/"+old.id,{transactionDate:"2047-01-01T00:00:00Z"});
  await blocked("DELETE","/transactions/"+old.id);
  await blocked("DELETE","/categories/"+cat.id);
  expect((await data("GET","/transactions/"+old.id)).amount).toBe(99);
  await blocked("POST","/goals",values);
  await blocked("PATCH","/goals/"+goal.id,{periodKey:"2047-01"});
  await blocked("PATCH","/goals/"+goal.id+"/toggle",{completionPercent:100});
  await blocked("DELETE","/goals/"+goal.id);
  await blocked("DELETE","/goals/"+plan.id);
  const current = await data("POST","/goals",{...values,periodKey:"2046-12"});
  await blocked("PATCH","/goals/"+current.id,{periodKey:"2046-11"});
  await data("PATCH","/goals/"+current.id+"/toggle",{completionPercent:100});
  const a = await data("POST","/transactions",spend("2046-11-30T17:00:00Z",10));
  await blocked("PATCH","/transactions/"+a.id,{transactionDate:"2046-11-30T16:59:59Z"});
  await data("POST","/transactions",spend("2046-12-01T16:59:59Z",20));
  await data("POST","/transactions",spend("2046-12-01T17:00:00Z",50));
  await data("POST","/transactions",{...spend("2046-12-01T15:00:00Z",1000),direction:"in"});
  const pending = await data("POST","/transactions/qr-init",{
    bankAccountId:account,categoryId:cat.id,qrType:"dynamic",modifiable:false,
    description:"Chờ",amount:60,recipientBankBin:"970436",recipientAccount:"001122",
  });
  const txPath = "/transactions/" + pending.transaction.id;
  // qr-init uses the database clock rather than this test's simulated January.
  const { pool } = await import("../src/config/db.js");
  await pool.query("UPDATE transactions SET transaction_date=$1 WHERE id=$2",
    ["2046-12-01T16:00:00Z",pending.transaction.id]);
  const path = "/transactions?month=2046-12&direction=out&limit=1&categoryId="+cat.id;
  for (const page of [1,2,3,4]) {
    const response = (await call("GET",path+"&page="+page)).json();
    expect(response.meta).toMatchObject({total:4,dailyTotals:{"2046-12-01":30,"2046-12-02":50}});
  }
  expect((await call("GET",path+"&status=pending")).json().meta.dailyTotals).toEqual({"2046-12-01":0});
  setDay("2047-02-01");
  await blocked("PATCH",txPath+"/confirm",{amount:60});
  await blocked("PATCH",txPath+"/cancel");
  await blocked("DELETE","/banks/accounts/"+account);
});

it("closes unrated daily goals at midnight without overwriting explicit zeroes or partial scores", async () => {
  const setDay = await calendarOn("2036-01-31");
  const parent = await data("POST", "/goals", { scope:"monthly", periodKey:"2036-01", title:"Tháng 1" }, other);
  const values = {scope:"daily",periodKey:"2036-01-31",parentId:parent.id,title:"Đọc sách"};
  const goal = await data("POST","/goals",values,other);
  const zero = await data("POST","/goals",values,other);
  const partial = await data("POST","/goals",values,other);
  const tomorrow = await data("POST","/goals",{...values,periodKey:"2036-02-01",parentId:null},other);
  const summary = async () => (await data("GET","/goals/summary?date=2036-01-31",undefined,other)).daily;
  const score = (id:string, completionPercent:number) => data("PATCH","/goals/"+id+"/toggle",
    {completionPercent,incompleteReason:"Bận"},other);
  expect((await call("PATCH","/goals/"+tomorrow.id+"/toggle",{isCompleted:true},other)).statusCode).toBe(403);
  await score(zero.id,0);
  await score(partial.id,60);
  expect(await summary()).toEqual({total:3,completed:0,rated:2,missed:0,percent:20});
  setDay("2036-02-01");
  expect(await summary()).toEqual({total:3,completed:0,rated:2,missed:1,percent:20});
  for (const id of [goal.id,zero.id,partial.id]) {
    const path = "/goals/"+id;
    expect((await call("PATCH",path,{periodKey:"2036-02-01"},other)).statusCode).toBe(403);
    expect((await call("PATCH",path+"/toggle",{isCompleted:true},other)).statusCode).toBe(403);
    expect((await call("DELETE",path,undefined,other)).statusCode).toBe(403);
  }
  expect((await call("DELETE","/goals/"+parent.id,undefined,other)).statusCode).toBe(403);
  expect((await call("POST","/goals",values,other)).statusCode).toBe(403);
  expect((await call("PATCH","/goals/"+tomorrow.id,{periodKey:values.periodKey},other)).statusCode).toBe(403);
  await score(tomorrow.id,75);
});

it("refreshes goal evidence only when an unrated day expires and keeps specific coaching", async () => {
  const setDay = await calendarOn("2036-12-31");
  const { env } = await import("../src/config/env.js");
  const old = env.NINE_ROUTER_MODEL;
  env.NINE_ROUTER_MODEL = "fixture";
  const outcomes: string[] = [];
  const result = {progress:0, ready:false, reason:"Thiếu kết quả đọc sách", nextStep:"Đọc 3 trang trước 21 giờ rồi ghi lại một ý."};
  const ai = vi.spyOn(globalThis,"fetch").mockImplementation(async (_,init) => {
    const input = JSON.parse(JSON.parse(String(init?.body)).messages[1].content);
    outcomes.push(input.steps[0].outcome);
    return Response.json({choices:[{message:{content:JSON.stringify(result)}}]});
  });
  try {
    const plan = await data("POST","/goals",{scope:"long_term",title:"Đọc hết sách"},other);
    await data("POST","/goals",{scope:"daily",periodKey:"2036-12-31",parentId:plan.id,title:"Đọc 3 trang"},other);
    const review = () => data("POST","/goals/"+plan.id+"/review",{},other);
    expect(await review()).toMatchObject(result);
    expect((await review()).unchanged).toBe(true);
    setDay("2037-01-01");
    expect((await review()).unchanged).toBe(false);
    setDay("2037-01-02");
    expect((await review()).unchanged).toBe(true);
    expect(outcomes).toEqual(["pending","missed"]);
  } finally {
    ai.mockRestore();
    env.NINE_ROUTER_MODEL = old;
  }
});

it("requires a current positive review and evidence from the owner's linked goals", async () => {
  await calendarOn("2037-04-01");
  const { env } = await import("../src/config/env.js");
  const old = env.NINE_ROUTER_MODEL;
  env.NINE_ROUTER_MODEL = "fixture";
  const answer = {
    ready: true,
    progress: 100,
    reason: "Có kết quả",
    nextStep: "Tiếp tục",
  };
  const ai = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () =>
      Response.json({
        choices: [{ message: { content: JSON.stringify(answer) } }],
      }),
    );
  try {
    const parent = await data("POST", "/goals", {
      scope: "long_term",
      title: "Chạy 5 km",
    });
    const mid = await data("POST", "/goals", {
      scope: "monthly",
      periodKey: "2037-04",
      parentId: parent.id,
      title: "Tập chạy",
    });
    const task = await data("POST", "/goals", {
      scope: "daily",
      periodKey: "2037-04-01",
      parentId: mid.id,
      title: "Chạy 5 km",
    });
    const path = "/goals/" + parent.id;
    const focus = (key: string) => data("GET", "/goals?focus=" + key);
    const daily = await focus("2037-04-01");
    expect(daily.map((row: any) => row.id)).toEqual(expect.arrayContaining([task.id,mid.id,parent.id]));
    expect(await focus("2037-04-02")).not.toContainEqual(expect.objectContaining({id:task.id}));
    expect(await focus("2037-04")).toContainEqual(expect.objectContaining({id:mid.id}));
    expect((await focus(mid.id)).map((row: any) => row.id).sort()).toEqual([task.id,mid.id,parent.id].sort());
    expect((await call("GET", "/goals?focus=" + mid.id, undefined, other)).statusCode).toBe(404);
    const finish = () => call("PATCH", path + "/toggle", { isCompleted: true });
    expect((await finish()).statusCode).toBe(409);
    expect((await call("POST", path + "/review", {}, other)).statusCode).toBe(
      404,
    );
    expect((await data("POST", path + "/review", {})).ready).toBe(false);
    await data("PATCH", "/goals/" + task.id + "/toggle", { isCompleted: true });
    answer.ready = false;
    await data("POST", path + "/review", {});
    expect((await finish()).statusCode).toBe(409);
    answer.ready = true;
    await data("PATCH", "/goals/" + task.id, { title: "Chạy 5 km" });
    expect(await data("POST", path + "/review", {})).toMatchObject({
      ready: false, unchanged: true, remaining: 3,
    });
    expect(ai).toHaveBeenCalledTimes(2);
    expect((await finish()).statusCode).toBe(409);
    await data("PATCH", "/goals/" + task.id, { note: "Đã chạy được 5 km" });
    await data("POST", path + "/review", {});
    const list = await data("GET", "/goals?scope=long_term");
    const details = await focus(parent.id);
    expect(details).toHaveLength(2);
    expect(details.find((g: any) => g.id === parent.id)).toEqual(list.find((g: any) => g.id === parent.id));
    expect(list.find((g: any) => g.id === parent.id)).toMatchObject({
      milestones: {completed:0, total:1},
      steps: { done: 1, total: 2 },
      review: { ready: true },
    });
    await data("PATCH", "/goals/" + task.id, { note: "Kết quả mới" });
    expect((await finish()).statusCode).toBe(409);
    await data("POST", path + "/review", {});
    expect((await finish()).statusCode).toBe(200);
    expect(
      (await data("PATCH", path + "/toggle", { completionPercent: 80, incompleteReason: "Cần tập thêm" }))
        .isCompleted,
    ).toBe(false);
  } finally {
    ai.mockRestore();
    env.NINE_ROUTER_MODEL = old;
  }
});

it("sends only outgoing aggregates and validates AI budget proposals", async () => {
  const { env } = await import("../src/config/env.js");
  const { accessToken: auth } = await data("POST", "/auth/register", {
    email: "advice@example.test", fullName: "Advice", password: "test-fixture-1234",
  }, "");
  const old = env.NINE_ROUTER_MODEL;
  env.NINE_ROUTER_MODEL = "fixture";
  const ai = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                summary: "Đi lại",
                suggestions: ["Đi bộ"],
                budgets: [
                  { index: 0, amountLimit: 120000, reason: "Theo tháng trước" },
                ],
              }),
            },
          },
        ],
      }),
    )
    .mockResolvedValue(Response.json({ choices: [] }));
  try {
    const month = "2038-11";
    const cat = (await data("GET", "/categories", undefined, auth))[0];
    for (const direction of ["in", "out"])
      await data("POST", "/transactions", {
        amount: direction === "in" ? 999888 : 10000,
        categoryId: cat.id,
        description: "secret-payment",
        direction,
        transactionDate: month + "-07T10:00:00Z",
      }, auth);
    const advice = await data("POST", "/ai/spending", { month }, auth);
    expect(advice.budgets[0]).toMatchObject({
      categoryId: null,
      amountLimit: 120000,
    });
    const payload = String(ai.mock.calls[0][1]?.body);
    expect(payload).toContain("10000");
    expect(payload).not.toMatch(
      /999888|secret-payment|advice@example.test|totalIncome/,
    );
    expect(await data("POST", "/ai/spending", { month }, auth)).toMatchObject({
      unchanged: true, remaining: 4, budgets: advice.budgets,
    });
    expect(ai).toHaveBeenCalledTimes(1);
    expect((await call("POST", "/ai/spending", { month: "2038-10" }, auth)).statusCode).toBe(
      502,
    );
    expect((await data("POST", "/ai/spending", { month }, auth)).remaining).toBe(4);
  } finally {
    ai.mockRestore();
    env.NINE_ROUTER_MODEL = old;
  }
});

it("shares five daily analyses across goals and spending, reuses reports and serializes calls", async () => {
  const { env } = await import("../src/config/env.js");
  const { pool } = await import("../src/config/db.js");
  const { user, accessToken: auth } = await data("POST", "/auth/register", {
    email: "quota@example.test", fullName: "Quota", password: "test-fixture-1234",
  }, "");
  const month = "2038-12";
  const categories = await data("GET", "/categories", undefined, auth);
  for (const [i, amount] of [331000, 316000, 123000].entries()) {
    await data("POST", "/transactions", {
      amount, direction: "out", categoryId: categories[i].id, description: "Test",
      transactionDate: month + "-06T10:00:00Z",
    }, auth);
  }
  for (const [i, amountLimit] of [2500000, 200000, 500000, 200000].entries()) {
    await data("POST", "/budgets", {
      month, amountLimit, categoryId: i ? categories[i - 1].id : null, autoRenew: false,
    }, auth);
  }
  const goal = await data("POST", "/goals", { scope: "long_term", title: "Đi bộ" }, auth);
  const review = "/goals/" + goal.id + "/review";
  const spend = (period = month) => data("POST", "/ai/spending", { month: period }, auth);
  const old = env.NINE_ROUTER_MODEL;
  env.NINE_ROUTER_MODEL = "fixture";
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  const ai = vi.spyOn(globalThis, "fetch").mockImplementation(async (_, init) => {
    await blocked;
    const input = JSON.parse(JSON.parse(String(init?.body)).messages[1].content);
    const output = input.goal
      ? { progress: 0, ready: false, reason: "Chưa tập", nextStep: "Đi bộ 1 km" }
      : {
          summary: "Vượt 131.000đ. " + "Dài ".repeat(50),
          suggestions: ["Dừng mua sắm", "Dừng mua sắm", "Cắt khoản phụ", "Dư thừa"],
          budgets: [1730000, 1, 184000, 200000].map((amountLimit, index) => ({
            amountLimit, index, reason: "Không hợp lý",
          })),
        };
    return Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] });
  });
  try {
    const pending = spend();
    await vi.waitFor(() => expect(ai).toHaveBeenCalledTimes(1));
    expect((await call("POST", "/ai/spending", { month }, auth)).json().error.code).toBe("AI_BUSY");
    release();
    expect(await pending).toMatchObject({
      remaining: 4, unchanged: false, summary: categories[0].name + " đã vượt hạn mức 131.000đ.",
      suggestions: ["Dừng mua sắm", "Cắt khoản phụ"], budgets: [],
    });
    expect((await spend()).unchanged).toBe(true);
    expect((await data("POST", review, {}, auth)).remaining).toBe(3);
    await data("POST", "/transactions", {
      amount: 10000, direction: "out", categoryId: categories[0].id, description: "Test",
      transactionDate: month + "-07T10:00:00Z",
    }, auth);
    expect(await spend()).toMatchObject({ remaining: 2, unchanged: false });
    expect((await spend("2038-10")).summary).toBe("Vượt 131.000đ.");
    expect((await spend("2038-11")).remaining).toBe(0);
    expect(await spend()).toMatchObject({ remaining: 0, unchanged: true });
    await data("PATCH", "/goals/" + goal.id, { title: "Đi bộ 10 km" }, auth);
    for (const res of [
      await call("POST", review, {}, auth),
      await call("POST", "/ai/spending", { month: "2039-01" }, auth),
    ]) {
      expect(res.statusCode).toBe(429);
      expect(res.json().error).toMatchObject({ code: "AI_DAILY_LIMIT", message: expect.stringContaining("5 lượt") });
    }
    expect(ai).toHaveBeenCalledTimes(5);
    await pool.query("UPDATE ai_usage SET usage_day=usage_day-1 WHERE user_id=$1", [user.id]);
    expect(await spend()).toMatchObject({ remaining: 5, unchanged: true });
    expect((await data("POST", review, {}, auth)).remaining).toBe(4);
    expect(ai).toHaveBeenCalledTimes(6);
  } finally {
    release();
    ai.mockRestore();
    env.NINE_ROUTER_MODEL = old;
  }
});

it("verifies reminder opt-in, skips completed days and sends once across competing workers", async () => {
  const { env } = await import("../src/config/env.js");
  const { pool } = await import("../src/config/db.js");
  const { today } = await import("../src/utils/api.js");
  const { runReminders, analysisDue } =
    await import("../src/modules/reminders/scheduler.js");
  expect(analysisDue("2026-03-01", "weekly")).toBe(true);
  expect(analysisDue("2028-02-29", "monthly")).toBe(true);
  expect(analysisDue("2028-02-28", "monthly")).toBe(false);
  const old = { ...env };
  Object.assign(env, {
    RESEND_API_KEY: "fixture",
    MAIL_FROM: "test@example.test",
    NINE_ROUTER_MODEL: "fixture",
  });
  const mail: { text: string; to: string[] }[] = [];
  const keys: string[] = [];
  let failed = false;
  const api = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (url, init) => {
      if (String(url).includes("resend.com")) {
        keys.push(new Headers(init?.headers).get("Idempotency-Key")!);
        mail.push(JSON.parse(String(init?.body)));
        if (failed) return new Response(null, { status: 503 });
        return Response.json({ id: "accepted" });
      }
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                expenses: "Chi hợp lý",
                goals: "Chạy bộ",
              }),
            },
          },
        ],
      });
    });
  try {
    const user = await data(
      "POST",
      "/auth/register",
      {
        email: "notify@example.test",
        password: "test-fixture-1234",
        fullName: "Notify",
      },
      "",
    );
    const auth = user.accessToken;
    const schedule = { enabled: true, time: "00:00", frequency: "daily" };
    const set = (extra = {}) =>
      data("PATCH", "/reminders", { ...schedule, ...extra }, auth);
    expect((await data("GET", "/reminders", undefined, auth)).enabled).toBe(
      false,
    );
    expect((await call("PATCH", "/reminders", schedule, auth)).statusCode).toBe(
      400,
    );
    await data("POST", "/reminders/code", {}, auth);
    expect((await call("POST", "/reminders/code", {}, auth)).statusCode).toBe(
      429,
    );
    const code = mail[0].text.match(/\d{6}/)[0];
    expect(await set({ code, time: "21:45", frequency: "weekly" })).toMatchObject({
      verified: true,
      enabled: true,
      time: "21:45",
    });
    // A confirmed expense alone must not suppress a daily journal reminder.
    await data("POST", "/transactions", {
      amount: 50000, categoryId: null, description: "Private lunch",
    }, auth);
    expect(await set()).toMatchObject({
      verified: true,
      enabled: true,
      frequency: "daily",
      time: "00:00",
    });
    const due = () =>
      pool.query(
        "UPDATE reminder_settings SET changed_at=now()-interval '1 day',last_day=NULL WHERE user_id=$1",
        [user.user.id],
      );
    const changedAt = (time: string) => pool.query(
      `UPDATE reminder_settings
       SET changed_at=((now() AT TIME ZONE $2)::date::text || ' ' || $3)::timestamp AT TIME ZONE $2
       WHERE user_id=$1`,
      [user.user.id, env.APP_TIMEZONE, time],
    );
    await changedAt("00:01:00");
    await runReminders();
    expect(mail).toHaveLength(1); // Saving after the scheduled minute starts tomorrow.
    await changedAt("00:00:45");
    await Promise.all([runReminders(), runReminders()]);
    await runReminders();
    expect(mail).toHaveLength(2);
    expect(mail[1].text).toContain("Chi hợp lý");
    expect(mail[1].text).toContain("Ghi một việc tốt");
    expect(mail[1].text).toContain("Ghi một điều cần cải thiện");
    expect(mail[1].text).not.toContain("Private lunch");
    expect(mail[1].text).not.toContain("giao dịch chờ xác nhận");
    expect(mail[1].to).toEqual(["notify@example.test"]);
    for (const type of ["good", "bad"])
      await data(
        "POST",
        "/reflections",
        { type, logDate: today(), content: "Test", improvementPlan: "Test" },
        auth,
      );
    await due();
    await runReminders();
    expect(mail).toHaveLength(2);
    const task = await data(
      "POST",
      "/goals",
      { scope: "daily", periodKey: today(), title: "Chạy" },
      auth,
    );
    await due();
    await runReminders();
    expect(mail[2].text).toContain("1 mục tiêu");
    failed = true;
    await due();
    await runReminders();
    expect(mail).toHaveLength(4);
    expect(mail[3].text).toContain("chưa thay đổi");
    expect(api.mock.calls.filter(([url]) => !String(url).includes("resend.com"))).toHaveLength(2);
    failed = false;
    await runReminders();
    expect(mail).toHaveLength(4);
    await pool.query(
      "UPDATE reminder_settings SET next_attempt=now()-interval '1 second' WHERE user_id=$1",
      [user.user.id],
    );
    await runReminders();
    expect(mail[4]).toEqual(mail[3]);
    expect(keys[4]).toBeTruthy();
    expect(keys[4]).toEqual(keys[3]);
    await set({ frequency: "off" });
    await due();
    await runReminders();
    expect(mail).toHaveLength(6);
    expect(mail[5].text).toContain("1 mục tiêu");
    expect(mail[5].text).not.toContain("Gợi ý AI");
    expect(mail[5].text).toContain("0% (Không đạt)");
    expect(mail[5].text).toContain("/goals");
    for (const completionPercent of [45,0,100]) {
      await data("PATCH","/goals/"+task.id+"/toggle",{completionPercent,incompleteReason:"Bận"},auth);
      await due();
      await runReminders();
      expect(mail).toHaveLength(6);
    }
    const pending = await data("POST","/goals",{scope:"daily",periodKey:today(),title:"Đọc sách"},auth);
    await set({ enabled: false });
    await due();
    await runReminders();
    expect(mail).toHaveLength(6);
    await data("DELETE", "/goals/" + task.id, undefined, auth);
    await data("DELETE", "/goals/" + pending.id, undefined, auth);
  } finally {
    api.mockRestore();
    Object.assign(env, old);
  }
});
