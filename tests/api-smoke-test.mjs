import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const origin = process.env.SMOKE_BASE_URL || "http://localhost:3000";
const api = "/api/v1";
let token;
let stage = "Cấu hình";

function webhookKey() {
  if (process.env.SEPAY_WEBHOOK_API_KEY)
    return process.env.SEPAY_WEBHOOK_API_KEY;
  try {
    return parseEnv(
      readFileSync(new URL("../backend/.env", import.meta.url), "utf8"),
    ).SEPAY_WEBHOOK_API_KEY;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

async function request(
  method,
  path,
  body,
  { authorization, expected, webhook = false } = {},
) {
  const url = new URL((webhook ? "" : api) + path, origin);
  const auth = authorization ?? (token && "Bearer " + token);
  const res = await fetch(url, {
    method,
    signal: AbortSignal.timeout(10000),
    headers: {
      ...(auth && { Authorization: auth }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  const label =
    method +
    " " +
    path +
    " → HTTP " +
    res.status +
    " " +
    (json?.error?.code ?? "");
  assert.ok(expected ? res.status === expected : res.ok, label);
  if (expected >= 400) {
    assert.equal(json?.success, false, label);
    return json.error;
  }
  assert.equal(json?.success, true, label);
  return json.data;
}

async function run(name, fn) {
  stage = name;
  const result = await fn();
  console.log("✓ " + name);
  return result;
}

async function smoke() {
  const key = webhookKey();
  assert.ok(
    key,
    "Cần SEPAY_WEBHOOK_API_KEY của backend kiểm thử trong môi trường hoặc backend/.env.",
  );
  const id = randomUUID();
  const credentials = {
    email: "qa-" + id + "@example.com",
    password: "Qa!" + randomUUID(),
  };
  const now = new Date();
  const day = new Intl.DateTimeFormat("sv-SE", {
    timeZone: process.env.APP_TIMEZONE || "Asia/Ho_Chi_Minh",
  }).format(now);
  const month = day.slice(0, 7);
  const get = (path) => request("GET", path);
  const post = (path, data) => request("POST", path, data);
  const patch = (path, data) => request("PATCH", path, data);
  await run("Đăng ký và đăng nhập", async () => {
    const registered = await post("/auth/register", {
      ...credentials,
      fullName: "QA smoke",
    });
    const login = await post("/auth/login", credentials);
    assert.ok(login.accessToken);
    token = login.accessToken;
    assert.equal((await get("/auth/me")).id, registered.user.id);
  });

  const account = await run(
    "Danh mục ngân hàng và liên kết VietinBank",
    async () => {
      const banks = await get("/banks/catalog");
      const bank = banks.find((b) => b.bin === "970415");
      assert.ok(bank, "Thiếu VietinBank trong catalog");
      const account = await post("/banks/accounts", {
        bankCode: bank.code,
        accountHolder: "QA SMOKE",
        accountNumber:
          String(BigInt("0x" + id.slice(0, 8))) +
          String(now.getTime()).slice(-6),
        sepayEnabled: true,
        sepayPrefix: "SEVQR",
        isDefault: true,
      });
      assert.ok(
        (await get("/banks/accounts")).some((row) => row.id === account.id),
      );
      return account;
    },
  );

  const category = await run(
    "Ngân sách chung, ngân sách danh mục và cảnh báo sau khoản chi",
    async () => {
      const category = await post("/categories", {
        name: "Ăn trưa QA",
        icon: "Utensils",
        color: "#059669",
      });
      for (const categoryId of [null, category.id]) {
        const budget = await post("/budgets", {
          month,
          categoryId,
          amountLimit: 100000,
          warnThreshold: 80,
        });
        assert.equal(budget.alertLevel, "safe");
      }
      await get("/budgets?month=" + month);
      const tx = await post("/transactions", {
        amount: 80000,
        categoryId: category.id,
        bankAccountId: account.id,
        description: "Bữa trưa",
        transactionDate: now.toISOString(),
      });
      assert.equal(tx.status, "confirmed");
      const budget = await get("/budgets?month=" + month);
      for (const row of [
        budget.overall,
        budget.byCategory.find((b) => b.categoryId === category.id),
      ]) {
        assert.equal(row?.alertLevel, "warning");
        assert.equal(row.spentAmount, 80000);
      }
      return category;
    },
  );

  const qr = {
    bankAccountId: account.id,
    description: "Chi thử QR",
    categoryId: category.id,
    amount: 20000,
    recipientBankBin: "970415",
    recipientAccount: "123456789",
  };
  const pending = await run(
    "QR tĩnh sinh SEVQR, QR động giữ mã đơn",
    async () => {
      const fixed = await post("/transactions/qr-init", {
        ...qr,
        qrType: "static",
        modifiable: true,
      });
      assert.equal(fixed.transaction.status, "pending");
      assert.equal(fixed.willAutoConfirmBySePay, true);
      assert.match(fixed.trackingCode, /CT[A-Z0-9]{4,8}\b/);
      assert.match(fixed.finalDescription, /SEVQR CT[A-Z0-9]{4,8}\b/);
      const dynamic = await post("/transactions/qr-init", {
        ...qr,
        qrType: "dynamic",
        modifiable: false,
        originalDescription: "ORDER-8877",
      });
      assert.equal(dynamic.finalDescription, "ORDER-8877");
      assert.equal(dynamic.transaction.status, "pending");
      assert.equal(dynamic.trackingCode, null);
      assert.equal(dynamic.willAutoConfirmBySePay, false);
      assert.equal(
        (await patch("/transactions/" + dynamic.transaction.id + "/cancel"))
          .status,
        "cancelled",
      );
      return fixed;
    },
  );

  await run(
    "Webhook kiểm tra khóa, xác nhận số tiền thực và chống ghi trùng",
    async () => {
      const payload = {
        id: now.getTime(),
        gateway: "VietinBank",
        transactionDate: day + " 12:00:00",
        accountNumber: account.accountNumber,
        code: null,
        content: pending.finalDescription,
        transferType: "out",
        description: pending.finalDescription,
        transferAmount: 21500,
        accumulated: 500000,
        referenceCode: "FT" + now.getTime(),
      };
      const hook = (secret, expected) =>
        request("POST", "/api/webhooks/sepay", payload, {
          authorization: "Apikey " + secret,
          expected,
          webhook: true,
        });
      const tx = () => get("/transactions/" + pending.transaction.id);
      await hook(key + "-invalid", 401);
      assert.equal((await tx()).status, "pending");
      await hook(key, 200);
      const confirmed = await tx();
      assert.equal(confirmed.status, "confirmed");
      assert.equal(confirmed.description, qr.description);
      assert.equal(confirmed.sepayReference, payload.referenceCode);
      assert.equal(Number(confirmed.amount), payload.transferAmount);
      await hook(key, 200);
      assert.equal((await get("/transactions?month=" + month)).length, 2);
      const { overall } = await get("/budgets?month=" + month);
      assert.equal(overall.spentAmount, 101500);
      assert.equal(overall.alertLevel, "exceeded");
    },
  );

  await run("Mục tiêu ngày bật/tắt và tổng kết", async () => {
    const goal = await post("/goals", {
      scope: "daily",
      periodKey: day,
      title: "Đi bộ",
      priority: 1,
    });
    for (const isCompleted of [true, false]) {
      assert.equal(
        (await patch("/goals/" + goal.id + "/toggle", { isCompleted, incompleteReason: isCompleted ? null : "Chưa đủ bước" }))
          .isCompleted,
        isCompleted,
      );
      const summary = await get(
        "/goals/summary?date=" + day + "&month=" + month,
      );
      assert.deepEqual(summary.daily, {
        total: 1,
        rated: 1,
        missed: 0,
        completed: Number(isCompleted),
        percent: isCompleted ? 100 : 0,
      });
    }
  });

  await run(
    "Nhật ký giới hạn 5/2, điểm thưởng, chuỗi và lịch sử tháng",
    async () => {
      for (const [type, max] of [
        ["good", 5],
        ["bad", 2],
      ]) {
        for (let n = 1; n <= max + 1; n++) {
          const body = {
            logDate: day,
            type,
            content: "Nhật ký QA " + n,
            ...(type === "bad" ? { improvementPlan: "Cải thiện QA " + n } : {}),
          };
          if (n > max) {
            const error = await request("POST", "/reflections", body, {
              expected: 422,
            });
            assert.ok(
              [
                "LIMIT_EXCEEDED",
                type.toUpperCase() + "_LIMIT_EXCEEDED",
              ].includes(error.code),
            );
          } else {
            const entry = await post("/reflections", body);
            assert.ok(entry.item.id);
            assert.equal(entry.stats.currentStreak, 1);
            assert.equal(
              entry.stats.totalPoints,
              type === "good" ? 10 + 5 * (n - 1) : 35,
            );
          }
        }
      }
      const journal = await get("/reflections?date=" + day);
      assert.equal(journal.good.length, 5);
      assert.equal(journal.bad.length, 2);
      assert.equal(journal.isDayComplete, true);
      assert.deepEqual(journal.stats, {
        totalPoints: 35,
        currentStreak: 1,
        longestStreak: 1,
        lastQualifiedDate: day,
      });
      const history = await get("/reflections/history?month=" + month);
      const entry = history.find((row) => row.date === day);
      assert.ok(entry?.isQualified && entry.isComplete);
      assert.equal(entry.goodCount, 5);
      assert.equal(entry.badCount, 2);
    },
  );
}

smoke().catch((error) => {
  console.error(
    "✗ " +
      stage +
      " (" +
      origin +
      ") — " +
      error.message +
      (error.cause?.code ? " · " + error.cause.code : ""),
  );
  process.exitCode = 1;
});
