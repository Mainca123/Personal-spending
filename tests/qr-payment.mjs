// Run from repo root after the frontend build. Optional test dependencies:
// npm install --prefix tests/.qa-tools playwright-core qrcode-terminal
import { chromium } from "./.qa-tools/node_modules/playwright-core/index.mjs";
import { preview } from "../frontend/node_modules/vite/dist/node/index.js";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { strict as assert } from "node:assert";
const require = createRequire(import.meta.url);
const QRCode = require(
  require.resolve("qrcode-terminal/vendor/QRCode", {
    paths: [
      join(process.cwd(), "tests/.qa-tools"),
      join(dirname(process.execPath), "node_modules/npm"),
    ],
  }),
);
process.chdir("frontend");
const server = await preview({
  preview: { host: "127.0.0.1", port: 5192, strictPort: true },
});
const browser = await chromium.launch({ channel: "chrome", headless: true });
const user = {
  id: "demo",
  role: "user",
  fullName: "Thử",
  email: "demo@example.test",
};
const banks = [
  {
    id: "1",
    bank: { bin: "970415", shortName: "VietinBank", appId: "icb" },
    isDefault: true,
    sepayEnabled: true,
  },
  {
    id: "2",
    bank: { bin: "970426", shortName: "MSB", appId: "msb" },
    accountNumber: "01112223456",
  },
];
const field = (id, v) => id + String(v.length).padStart(2, "0") + v;
const origin = "http://127.0.0.1:5192/";
const scenarios = [
  { width: 414, bin: "971025", account: "PSP2611116700000204", auto: true },
  {
    width: 320,
    bin: "970436",
    account: "000001002",
    name: "TRAN THI MINH ANH",
    fixed: "ORDER 123",
    enter: "85000",
  },
  {
    width: 390,
    bin: "970436",
    account: "0011223344",
    name: "NGUYEN MINH",
    fixed: "SHOP123",
    amount: "64000",
    dynamic: true,
  },
  { width: 360, bin: "970415", account: "0012345", amount: "65000" },
];
try {
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    locale: "vi-VN",
  });
  page.setDefaultTimeout(9000);
  await page.addInitScript(
    (u) => localStorage.setItem("gon_user_hint", JSON.stringify(u)),
    user,
  );
  let payload, tx;
  await page.route("**/*", async (r) => {
    const url = new URL(r.request().url());
    if (url.hostname === "dl.vietqr.io") {
      return r.fulfill({ status: 204 });
    }
    if (url.hostname !== "127.0.0.1") return r.abort();
    if (!url.pathname.startsWith("/api/")) return r.continue();
    const key = url.pathname.slice(8);
    if (key === "transactions/qr-init") {
      payload = r.request().postDataJSON();
      tx = {
        ...payload,
        id: "tx",
        status: "pending",
        source: "qr_static",
        transactionDate: new Date().toISOString(),
      };
    }
    if (key === "transactions/tx/confirm") {
      const body = r.request().postDataJSON();
      tx = {
        ...tx,
        status: "confirmed",
        amount: body.amount,
        sepayReference: body.referenceCode,
      };
    }
    const auto = payload?.modifiable && payload.bankAccountId === "1";
    const data =
      {
        "auth/refresh": { user, accessToken: "test" },
        "banks/accounts": banks,
        categories: [{ id: "cat", name: "Ăn uống" }],
        budgets: { byCategory: [] },
        "stats/overview": { totalSpent: 85000 },
        "transactions/qr-init": {
          transaction: tx,
          willAutoConfirmBySePay: auto,
          finalDescription: auto
            ? "SEVQR CT12345678"
            : payload?.originalDescription,
        },
        "transactions/tx": tx,
        "transactions/tx/confirm": tx,
        transactions: [
          tx,
          { ...tx, id: "void", status: "cancelled", description: "Đã bỏ" },
        ],
      }[key] ?? [];
    await r.fulfill({ json: { success: true, data } });
  });
  for (const s of scenarios) {
    payload = tx = undefined;
    await page.setViewportSize({ width: s.width, height: 810 });
    await page.goto(origin + "qr");
    await page.evaluate(() => localStorage.removeItem("pendingTxId:demo"));
    const raw =
      "000201" +
      field("01", s.dynamic ? "12" : "11") +
      field(
        "38",
        field("00", "A000000727") +
          field("01", field("00", s.bin) + field("01", s.account)),
      ) +
      (s.amount ? field("54", s.amount) : "") +
      (s.name ? field("59", s.name) : "") +
      (s.fixed ? field("62", field("08", s.fixed)) : "");
    const qr = new QRCode(-1, 1);
    qr.addData(raw);
    qr.make();
    const uri = await page.evaluate((matrix) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = (matrix.length + 8) * 8;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "black";
      matrix.forEach((row, y) =>
        row.forEach((v, x) => {
          if (v) ctx.fillRect((x + 4) * 8, (y + 4) * 8, 8, 8);
        }),
      );
      return canvas.toDataURL();
    }, qr.modules);
    await page
      .locator("input[type=file]")
      .setInputFiles({
        name: "qr.png",
        mimeType: "image/png",
        buffer: Buffer.from(uri.split(",")[1], "base64"),
      });
    await page.locator(".qr-options").waitFor();
    const card = page.locator(".qr-card");
    assert.doesNotMatch(
      await card.innerText(),
      /SePay|SEVQR|ORDER 123|SHOP123/i,
    );
    assert.ok(
      (await card.locator(".qr-destination").innerText()).includes(
        s.name || (s.bin === "971025" ? "MoMo" : "VietinBank"),
      ),
    );
    if (s.width === 390)
      assert.match(
        await page.locator(".qr-options [aria-pressed=true]").innerText(),
        /MSB/,
      );
    await page
      .locator(".qr-options button")
      .nth(s.auto ? 0 : 1)
      .click();
    const input = card.locator("input[inputmode=numeric]");
    assert.equal(await input.count(), s.enter ? 1 : 0);
    if (s.enter) await input.fill(s.enter);
    await card.locator("select").selectOption("cat");
    const note = card.getByLabel("Nội dung khoản chi");
    await note.fill("   ");
    const submit = card.locator("button[type=submit]");
    assert.ok(await submit.isDisabled());
    await note.fill("Bữa trưa");
    assert.ok(
      await card.evaluate(
        (c) =>
          c.scrollWidth <= c.clientWidth &&
          document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll(".qr-card img")).every(
        (i) => i.naturalWidth > 0,
      ),
    );
    if (process.env.QR_PREVIEW)
      await page.screenshot({
        path: join(process.env.QR_PREVIEW, "qr-" + s.width + ".png"),
        fullPage: true,
      });
    const [request] = await Promise.all([
      page.waitForRequest("https://dl.vietqr.io/**"),
      submit.click(),
    ]);
    const link = new URL(request.url()).searchParams;
    assert.equal(payload.description, "Bữa trưa");
    assert.equal(
      payload.amount,
      s.fixed ? Number(s.amount || s.enter) : undefined,
    );
    assert.equal(link.get("am"), s.enter || (s.fixed && s.amount) || null);
    assert.equal(link.get("tn"), s.fixed || (s.auto ? "SEVQR CT12345678" : ""));
    assert.equal(link.get("app"), s.auto ? "icb" : "msb");
    assert.ok(!link.toString().includes("tr%C6%B0a"));
    if (s.enter) {
      await page.getByText("Kiểm tra giao dịch", { exact: true }).click();
      await page.getByLabel("Mã giao dịch ngân hàng").fill("FT001122");
      await page.getByText("Xác nhận đã chuyển khoản", { exact: true }).click();
      await page.locator("dialog").waitFor({ state: "hidden" });
      await page.waitForURL(origin + "expenses");
      await page.getByText("Mã GD · FT001122").waitFor();
      assert.equal(await page.getByText("Đã bỏ").count(), 0);
    }
    await page.evaluate(() => localStorage.removeItem("pendingTxId:demo"));
    console.log(s.width, "OK");
  }
} finally {
  await browser.close();
  await server.close();
}
