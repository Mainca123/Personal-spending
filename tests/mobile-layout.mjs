// Run from the repository root with Chrome and the optional test package installed.
import { chromium } from "./.qa-tools/node_modules/playwright-core/index.mjs";
import { createServer } from "../frontend/node_modules/vite/dist/node/index.js";

process.chdir("frontend");
process.env.VITE_API_BASE_URL = "/api/v1";
const server = await createServer({
  server: { host: "127.0.0.1", port: 5188, strictPort: true },
});
await server.listen();
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    locale: "vi-VN",
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(6500);
  page.on("pageerror", (e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
  const user = {
    id: "test",
    email: "nguoithunghiemdiendienthoai@example.test",
    role: "user",
    fullName: "Người thử nghiệm",
  };
  const category = {
    id: "a",
    name: "Hóa đơn & Nhà cửa",
    icon: "tag",
    color: "#326f60",
  };
  const budget = {
    id: "b",
    categoryId: "a",
    categoryName: category.name,
    amountLimit: 3100000,
    budgetType: "max",
    percentUsed: 95,
    spentAmount: 2945000,
    remainingAmount: 155000,
    alertLevel: "warning",
    autoRenew: true,
    warnThreshold: 80,
  };
  const goal = {
    id: "g",
    title: "Học tiếng Anh mỗi ngày để đạt IELTS 7.0",
    scope: "daily",
    priority: 1,
    isCompleted: false,
    periodKey: "2026-12-18",
  };
  const tx = {
    id: "t",
    amount: 1200000,
    description: "Mua đồ nội thất và thanh toán hóa đơn trong tháng",
    transactionDate: new Date().toISOString(),
    categoryId: "a",
    status: "confirmed",
    direction: "out",
    source: "manual",
  };
  let approved = false;
  await page.addInitScript(
    (user) => location.pathname === "/login"
      ? localStorage.removeItem("gon_user_hint")
      : localStorage.setItem("gon_user_hint", JSON.stringify(user)),
    user,
  );
  await page.route("**/*", async (r) => {
    const url = new URL(r.request().url());
    if (url.hostname !== "127.0.0.1") return r.abort();
    if (!url.pathname.startsWith("/api/")) return r.continue();
    const key = url.pathname.slice(8);
    const scope = url.searchParams.get("scope");
    const data =
      {
        "auth/refresh": { user, accessToken: "sample" },
        categories: [category],
        transactions: [tx],
        "stats/overview": {
          totalSpent: 12500000,
          previousMonthSpent: 3500000,
          spentChangePercent: 22.5,
          alertCount: { warning: 1, exceeded: 0 },
          overallBudget: { ...budget, categoryId: null },
          categoryBudgets: [budget],
          byCategory: [
            {
              categoryName: category.name,
              total: 2945000,
              color: category.color,
              percent: 100,
            },
          ],
          dailyTrend: [{ date: "2026-12-18", total: 2945000 }],
        },
        budgets: { overall: null, byCategory: [budget] },
        "banks/accounts": [
          {
            id: "acc",
            bankCode: "VCB",
            accountNumber: "0123456789999",
            bank: { shortName: "Vietcombank", code: "VCB" },
            isDefault: true,
            sepayEnabled: true,
          },
        ],
        "banks/catalog": [],
        "goals/summary": { daily: { total: 1, completed: 0 } },
        goals: [
          {
            ...goal,
            scope,
            steps: { done: 1, total: 1 },
            isCompleted: scope === "monthly",
            parentId: scope === "monthly" ? "g" : null,
            review: approved
              ? {
                  ready: true,
                  progress: 100,
                  reason: "Đạt đủ các mốc.",
                  nextStep: "Duy trì luyện tập.",
                }
              : undefined,
          },
        ],
        reflections: {
          date: "2026-12-18",
          good: [],
          bad: [],
          stats: { totalPoints: 500, currentStreak: 3, longestStreak: 7 },
        },
        "reflections/history": [],
        reminders: {
          enabled: false,
          time: "20:00",
          frequency: "weekly",
          verified: true,
          mailAvailable: true,
          aiAvailable: true,
          timezone: "Asia/Ho_Chi_Minh",
        },
        "ai/spending": {
          summary: "Chi nhà ở chiếm tỷ trọng lớn.",
          suggestions: ["Kiểm tra hóa đơn tuần tới."],
          budgets: [
            {
              categoryId: "a",
              categoryName: category.name,
              amountLimit: 3200000,
              reason: "Theo số đã chi.",
            },
          ],
        },
        "goals/g/review": {
          ready: true,
          progress: 100,
          reason: "Đạt đủ các mốc.",
          nextStep: "Duy trì luyện tập.",
        },
      }[key] ?? [];
    if (key === "goals/g/review") approved = true;
    await r.fulfill({
      json: { success: true, data, meta: { page: 1, limit: 10, total: 1 } },
    });
  });
  const report = async (name, w) => {
    await page.waitForTimeout(320);
    const issues = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          "button,a,select,input,h1,h2,strong,main,dialog[open],.card,.period,.tx,.heading",
        ),
      ].flatMap((el) => {
        const r = el.getBoundingClientRect();
        if (!r.width || el.type === "hidden") return [];
        const tag =
          el.className ||
          el.ariaLabel ||
          el.textContent?.slice(0, 16) ||
          el.tagName;
        if (
          r.left < -0.5 ||
          r.right > innerWidth + 0.5 ||
          (el.scrollWidth > el.clientWidth + 2 &&
            el.clientWidth &&
            el.tagName !== "INPUT" &&
            el.tagName !== "SELECT")
        )
          return [
            [
              tag,
              Math.round(r.x),
              Math.round(r.right),
              el.scrollWidth - el.clientWidth,
            ],
          ];
        return [];
      }),
    );
    if (issues.length) {
      console.error(w, name, issues);
      process.exitCode = 1;
    }
    if (w === 320 || w === 390)
      await page.screenshot({
        path: "../tests/.qa-tools/" + w + name + ".png",
      });
  };
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 760 });
    for (const name of [
      "",
      "expenses",
      "budgets",
      "budgets?tab=categories",
      "goals",
      "settings",
      "reflections",
      "banks",
      "qr",
    ]) {
      approved = false;
      await page.goto("http://127.0.0.1:5188/" + name);
      await page.locator("main h1").first().waitFor({ timeout: 8000 });
      await report(name.split("?")[1] ? "categories" : name || "home", width);
      if (name === "expenses") {
        if (
          await page
            .locator("article.tx .btn")
            .first()
            .evaluate((el) => el.getBoundingClientRect().height > 52)
        )
          throw Error("Wrapped edit label");
        await page.getByLabel("Ghi chi tiêu").first().click();
        await report("expense", width);
      }
      if (name === "goals") {
        await page.getByRole("button", { name: "Thêm", exact: true }).click();
        await report("goal-editor", width);
        await page.getByLabel("Đóng", { exact: true }).click();
        await page.getByText("Dài hạn", { exact: true }).first().click();
        await report("long", width);
        const button = page.locator(
          'button[aria-label^="Đổi trạng thái"]:visible',
        );
        if (!(await button.isDisabled()))
          throw Error("completion is not locked");
        await page.getByText("Đánh giá với AI", { exact: true }).click();
        await page
          .getByText("Đủ căn cứ", { exact: false })
          .first()
          .waitFor({ timeout: 3000 });
        if (await button.isDisabled()) throw Error("completion is locked");
        await report("review", width);
      }
      if (name === "settings") {
        await page.getByLabel("Nhắc tôi mỗi ngày").check();
        await page.getByLabel("Chọn giờ 24h").first().click();
        await page.getByText("Xong", { exact: true }).scrollIntoViewIfNeeded();
        await report("clock", width);
        await page.getByText("Xong", { exact: true }).click();
        await page.getByText("Lưu lịch nhắc").scrollIntoViewIfNeeded();
        await report("mail", width);
        const request = page.waitForRequest(r => r.method() === "PATCH" && r.url().endsWith("/reminders"));
        await page.getByText("Lưu lịch nhắc").click();
        if (!(await request).postDataJSON().enabled) throw Error("Reminder opt-in failed");
      }
      if (name === "budgets") {
        await page.getByText("Phân tích bằng AI").click();
        await page.getByText("Xem và chỉnh hạn mức").scrollIntoViewIfNeeded();
        await report("advice", width);
        await page.getByText("Xem và chỉnh hạn mức").click();

        if (
          !(await page
            .locator("dialog input[inputmode=numeric]")
            .first()
            .inputValue()
            .then((t) => t === "3.200.000"))
        )
          throw Error("amount");
        await report("limit", width);
      }
      if (!name) {
        if (
          await page
            .locator(".topbar")
            .evaluate(
              (el) =>
                el.querySelector(".period").getBoundingClientRect().right >
                el.querySelector(".actions").getBoundingClientRect().left,
            )
        )
          throw Error("Month picker overlaps actions");
        await page.getByLabel("Tháng sau").first().click();
        await page.getByLabel("Tháng trước").first().click();
      }
    }
    await page.goto("http://127.0.0.1:5188/login");
    await page.locator(".auth-panel").waitFor();
    await report("login", width);
    await page.getByText("Quên mật khẩu?", {exact:true}).click();
    await report("password", width);
  }
} finally {
  await browser?.close();
  await server.close();
}
