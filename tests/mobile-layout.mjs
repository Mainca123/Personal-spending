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
  const laptopOnly = process.argv.includes("--laptop");
  const page = await browser.newPage({
    isMobile: !laptopOnly,
    hasTouch: !laptopOnly,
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
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date());
  const month = today.slice(0, 7);
  const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0,10);
  const goal = {
    priority: 1,
    isCompleted: false,
    periodKey: today,
    scope: "daily",
    parentId: null,
  };
  const initialGoals = [
    {
      ...goal,
      id: "g",
      scope: "long_term",
      periodKey: null,
      title: "Chạy liên tục 5 km",
        milestones: { total: 3, completed: 2 },
      steps: { done: 3, total: 5 },
    },
    {
      ...goal,
      id: "a",
      scope: "monthly",
      periodKey: "2025-10",
      title: "Chạy liên tục 2 km",
      parentId: "g",
      isCompleted: true,
    },
    {
      ...goal,
      id: "b",
      scope: "monthly",
      periodKey: "2025-11",
      title: "Chạy liên tục 4 km",
      parentId: "g",
      isCompleted: true,
    },
    {
      ...goal,
      id: "c",
      scope: "monthly",
      periodKey: month,
      title: "Chạy thử đủ 5 km",
      parentId: "g",
    },
    { ...goal, id: "run", title: "Chạy nhẹ 20 phút", parentId: "c" },
    { ...goal, id: "read", title: "Đọc 10 trang sách", priority: 2 },
    { ...goal, id: "missed", title: "Việc hôm qua", periodKey: yesterday },
    {
      ...goal,
      id: "stretch",
      title: "Giãn cơ buổi sáng",
      parentId: "c",
      isCompleted: true,
    },
  ];
  let goals, journal;
  function resetData() {
    goals = structuredClone(initialGoals);
    journal = {
      date: today,
      good: [
        { id: "meal", content: "Mình đã nấu cơm mang đi làm." },
        { id: "bike", content: "Mình giúp bạn sửa chiếc xe đạp." },
      ],
      bad: [],
      isGoodQualified: true,
      stats: { totalPoints: 240, currentStreak: 6, longestStreak: 12 },
    };
  }
  resetData();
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
  const categories = [
    category,
    ...[
      "Ăn uống",
      "Di chuyển",
      "Mua sắm",
      "Sức khỏe",
      "Học tập",
      "Giải trí",
      "Khác",
    ].map((name, i) => ({ ...category, id: String(i), name })),
  ];
  categories[1].color = "#b45309";
  categories[2].color = "#3471b8";
  const overall = {
    ...budget,
    id: "total",
    categoryId: null,
    categoryName: null,
    amountLimit: 7500000,
    spentAmount: 4320000,
    remainingAmount: 3180000,
    percentUsed: 57.6,
    alertLevel: "safe",
  };
  const meals = {
    ...budget,
    id: "meals",
    categoryId: "0",
    categoryName: "Ăn uống",
    amountLimit: 2000000,
    spentAmount: 1800000,
    remainingAmount: 200000,
    percentUsed: 90,
  };
  const limits = [
    meals,
    {
      ...budget,
      amountLimit: 1900000,
      spentAmount: 1200000,
      remainingAmount: 700000,
      percentUsed: 63,
      alertLevel: "safe",
    },
  ];
  let approved = false;
  let analyzed = false;
  let limitReached = false;
  await page.addInitScript(
    (user) =>
      location.pathname === "/login"
        ? localStorage.removeItem("gon_user_hint")
        : localStorage.setItem("gon_user_hint", JSON.stringify(user)),
    user,
  );
  await page.route("**/*", async (r) => {
    const url = new URL(r.request().url());
    if (url.hostname !== "127.0.0.1") return r.abort();
    if (!url.pathname.startsWith("/api/")) return r.continue();
    const key = url.pathname.slice(8);
    if (limitReached && (key === "ai/spending" || key === "goals/g/review")) {
      limitReached = false;
      return r.fulfill({
        status: 429,
        json: {
          success: false,
          error: { code: "AI_DAILY_LIMIT", message: "Bạn đã dùng hết 5 lượt phân tích AI hôm nay." },
        },
      });
    }
    const scope = url.searchParams.get("scope");
    const focus = url.searchParams.get("focus");
    const period = url.searchParams.get("periodKey");
    const req = r.request(),
      method = req.method(),
      body = req.postDataJSON();
    const respond = (data) => r.fulfill({ json: { success: true, data } });
    if (key.startsWith("categories/") && method === "PATCH") {
      const category = categories.find((c) => c.id === key.split("/")[1]);
      return respond(Object.assign(category, body));
    }
    if (key.startsWith("goals/") && method === "DELETE") {
      goals = goals.filter((g) => g.id !== key.split("/")[1]);
      return respond(null);
    }
    if (key.startsWith("reflections/") && method === "DELETE") {
      journal.bad = journal.bad.filter((g) => g.id !== key.split("/")[1]);
      return respond(null);
    }
    if (key === "goals" && method === "POST") {
      const saved = { ...goal, ...body, id: "new" + goals.length };
      goals.push(saved);
      return respond(saved);
    }
    if (key.startsWith("goals/") && method === "PATCH") {
      const g = goals.find((g) => g.id === key.split("/")[1]);
      if (key.endsWith("/toggle")) {
        if (body.isCompleted) Object.assign(g, {completionPercent:100, incompleteReason:null});
        else g.isCompleted = false;
      }
      Object.assign(g, body);
      approved = false;
      return respond(g);
    }
    if (key === "reflections" && method === "POST") {
      const item = { id: "added", ...body };
      journal[body.type].push(item);
      return respond({ item, stats: journal.stats, pointsEarned: 5 });
    }
    if (key.startsWith("reflections/") && method === "PATCH") {
      const item = [...journal.good, ...journal.bad].find(
        (g) => g.id === key.split("/")[1],
      );
      Object.assign(item, body);
      return respond({ item, stats: journal.stats });
    }
    const data =
      {
        "auth/refresh": { user, accessToken: "sample" },
        categories,
        transactions: [
          {
            ...tx,
            id: "lunch",
            amount: 55000,
            categoryId: "0",
            description: "Cơm trưa",
          },
          {
            ...tx,
            id: "ride",
            amount: 35000,
            categoryId: "1",
            description: "Đi làm",
          },
          tx,
        ].slice(0, Number(url.searchParams.get("limit") ?? 20)),
        "stats/overview": {
          totalSpent: overall.spentAmount,
          previousMonthSpent: 3500000,
          spentChangePercent: 22.5,
          alertCount: { warning: 1, exceeded: 0 },
          overallBudget: overall,
          categoryBudgets: limits,
          byCategory: [1200000, 1800000, 520000, 450000, 350000].map(
            (total, i) => ({
              categoryId: categories[i].id,
              categoryName: categories[i].name,
              color: categories[i].color,
              total,
            }),
          ),
          dailyTrend: [
            120, 300, 210, 80, 360, 240, 100, 170, 450, 230, 120, 360, 140, 280,
            440, 150, 260, 310,
          ].map((n, i) => ({
            date: month + "-" + String(i + 1).padStart(2, "0"),
            total: n * 1000,
          })),
        },
        budgets: { overall, byCategory: limits },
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
        "goals/summary": {
          daily: { total: 3, completed: 1, rated: 1, missed: 0, percent: 33 },
          monthly: { total: 1, completed: 0 },
          longTerm: { total: 1, completed: 0 },
        },
        goals: goals
          .filter((g) => {
            if (key !== "goals") return false;
            if (scope) return g.scope === scope && (!period || period === g.periodKey);
            if (!focus) throw Error("Unexpected full history request");
            if (/^\d{4}-/.test(focus))
              return g.periodKey === focus || g.scope === "long_term" ||
                goals.some(item => item.periodKey === focus && item.parentId === g.id);
            return g.id === focus || g.parentId === focus ||
              goals.some(item => item.id === focus && item.parentId === g.id);
          })
          .map((g) =>
            g.id === "g" && approved
              ? {
                  ...g,
                  review: {
                    ready: true,
                    progress: 100,
                    reason: "Đạt đủ các mốc.",
                    nextStep: "Duy trì luyện tập.",
                  },
                }
              : g,
          ),
        reflections: {
          ...journal,
          date: url.searchParams.get("date") || today,
        },
        "reflections/history": [
          {
            date: today,
            isQualified: !!journal.good.length,
            isComplete: !!journal.good.length && !!journal.bad.length,
          },
        ],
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
          unchanged: analyzed,
          remaining: 3,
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
          unchanged: approved,
          remaining: 4,
          ready: true,
          progress: 100,
          reason: "Đạt đủ các mốc.",
          nextStep: "Duy trì luyện tập.",
        },
      }[key] ?? [];
    if (key === "goals/g/review") approved = true;
    if (key === "ai/spending") analyzed = true;
    await r.fulfill({
      json: {
        success: true,
        data,
        meta: {
          page: 1,
          limit: 20,
          total: Array.isArray(data) ? data.length : 1,
        },
      },
    });
  });
  const checkCategoryColor = async (row, expected) => {
    const mark = row.locator(".pocket-symbol");
    await mark.waitFor();
    const actual = await mark.evaluate((el) => getComputedStyle(el).color);
    if (actual !== expected)
      throw Error("Category color " + actual + " instead of " + expected);
  };
  const checkDailyTotal = async () => {
    const heading = page.locator(".ledger-day").first();
    await heading.getByText("Tổng chi 1.290.000đ", { exact: true }).waitFor();
    const gap = await heading.evaluate((el) => {
      const date = el.querySelector("span").getBoundingClientRect();
      const total = el.querySelector("strong").getBoundingClientRect();
      return total.top >= date.bottom ? Infinity : total.left - date.right;
    });
    if (gap < 0 || gap > 10) throw Error("Daily total should follow date: " + gap);
  };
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
  const trigger = page.locator(".tw-trigger");
  const wheels = page.locator(".tw-wheel");
  const checkClock = async (expected) => {
    await page.waitForTimeout(250);
    const state = await page.locator(".tw-stage").evaluate((stage) => {
      const center = (node) => {
        const box = node.getBoundingClientRect();
        return box.y + box.height / 2;
      };
      const band = center(stage.querySelector(".tw-highlight"));
      const selected = [...stage.querySelectorAll('[aria-selected="true"]')];
      return {
        time: selected.map((el) => el.textContent).join(":"),
        offsets: [...selected, stage.querySelector(".tw-colon")].map(
          (el) => center(el) - band,
        ),
      };
    });
    if (
      state.time !== expected ||
      state.offsets.some((v) => Math.abs(v) > 1) ||
      (await trigger.innerText()).replace(/\s/g, "") !== expected
    )
      throw Error(
        "Clock expected " + expected + ", got " + JSON.stringify(state),
      );
  };
  const rollTo = async (value) => {
    await wheels.evaluateAll((cols, parts) => {
      cols.forEach((col, i) => {
        col.scrollTop = col.querySelector(".tw-item").offsetHeight * parts[i];
      });
    }, value.split(":").map(Number));
    await checkClock(value);
  };
  for (const width of laptopOnly ? [] : [320, 360, 390, 414, 430]) {
    const height = width === 360 ? 640 : 760;
    await page.setViewportSize({ width, height });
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
      resetData();
      if (width === 414 && !["expenses", "settings", "goals"].includes(name)) continue;
      analyzed = false;
      await page.goto("http://127.0.0.1:5188/" + name);
      await page
        .locator(".pocket-header h1")
        .first()
        .waitFor({ timeout: 8000 });
      await page
        .locator("main > :not(p):visible")
        .first()
        .waitFor({ timeout: 8000 });
      await report(name.split("?")[1] ? "categories" : name || "home", width);
      if (name === "expenses") {
        await checkDailyTotal();
        await page.locator(".pocket-row").first().click();
        await page.getByRole("dialog", { name: "Sửa khoản chi" }).waitFor();
        await page.getByLabel("Đóng", { exact: true }).click();
        await page.getByText("Tìm & lọc").click();
        await report("filter", width);
        await page.getByRole("button", { name: "Ghi khoản chi" }).click();
        await page.getByLabel("Ăn uống", { exact: true }).check();
        await page.getByText("+50k", { exact: true }).click();
        await report("expense", width);
        const dateField = page.locator('dialog input[name="datePart"]');
        await dateField.scrollIntoViewIfNeeded();
        const dateBounds = await dateField.boundingBox();
        const saveBounds = await page.getByText("Lưu khoản chi").boundingBox();
        if (
          !dateBounds ||
          !saveBounds ||
          dateBounds.y + dateBounds.height > saveBounds.y ||
          saveBounds.y + saveBounds.height > height
        )
          throw Error("Expense date or save button covered");
        await report("expense-date", width);
        const original = (await trigger.innerText()).replace(/\s/g, "");
        await trigger.click();
        await checkClock(original);
        await rollTo("19:48");
        await report("expense-clock", width);
        await page.locator(".tw-done").click();
        const submit = page.waitForRequest(
          (r) => r.method() === "POST" && r.url().endsWith("/transactions"),
        );
        await page.getByText("Lưu khoản chi").click();
        const payload = (await submit).postDataJSON();
        if (
          payload.amount !== 50000 ||
          payload.categoryId !== "0" ||
          payload.direction !== "out" ||
          new Date(payload.transactionDate).getHours() !== 19 ||
          new Date(payload.transactionDate).getMinutes() !== 48
        )
          throw Error("Wrong expense data");
      }
      const buttonNamed = (name) =>
        page.getByRole("button", { name, exact: true });
      if (name === "goals") {
        await buttonNamed("Thêm mục tiêu").click();
        await report("goal-editor", width);
        await buttonNamed("Theo tháng").click();
        await buttonNamed("Theo ngày").click();
        await page.getByLabel("Tên mục tiêu").fill("Chạy thêm 5 phút");
        await page.getByLabel("Thuộc mục tiêu tháng").selectOption("c");
        await buttonNamed("Lưu mục tiêu").click();
        await page.getByText("Chạy thêm 5 phút", { exact: true }).waitFor();
        if (goals.at(-1).parentId !== "c" || goals.at(-1).periodKey !== today)
          throw Error("Goal link failed");
        await buttonNamed("Hoàn thành Chạy thêm 5 phút").click();
        await buttonNamed("50%").click();
        if (!await buttonNamed("Lưu tiến độ").isDisabled()) throw Error("Missing reason");
        await page.getByLabel("Lý do chưa đạt 100%").fill("Chưa chạy đủ giờ");
        await report("progress", width);
        await buttonNamed("Lưu tiến độ").click();
        await page.getByText("50% · Hoàn thành khá", {exact:true}).waitFor();
        await page.getByText("Đã có kết quả · 2").waitFor();
        await page.getByText("Đã lưu 50% · Hoàn thành khá", {exact:true}).waitFor();
        await report("rated",width);
        await buttonNamed("Sửa tiến độ Chạy thêm 5 phút").click();
        await buttonNamed("100%").click();
        await buttonNamed("Lưu tiến độ").click();
        await buttonNamed("Sửa tiến độ Chạy thêm 5 phút").waitFor();
        await page.getByText("Chạy thêm 5 phút", { exact: true }).click();
        await buttonNamed("Sửa").click();
        await page.getByLabel("Tên mục tiêu").fill("Bài tập mới");
        await buttonNamed("Lưu mục tiêu").click();
        await page
          .locator("dialog")
          .getByText("Bài tập mới", { exact: true })
          .waitFor();
        await buttonNamed("Sửa").click();
        page.once("dialog", (d) => d.accept());
        await buttonNamed("Xóa mục tiêu").click();
        await page.locator("dialog").waitFor({ state: "hidden" });
        if (goals.some((g) => g.title === "Bài tập mới"))
          throw Error("Goal not deleted");
        await buttonNamed("Đổi ngày").click();
        await buttonNamed("Kỳ trước").click();
        await page.getByText("Bỏ lỡ đánh giá").waitFor();
        if (await page.locator(".toast").count()) throw Error("Stale score after date change");
        await report("missed",width);
        if (await buttonNamed("Thêm mục tiêu").count()) throw Error("Past day allows create");
        await page.getByText("Việc hôm qua",{exact:true}).click();
        await page.locator("dialog").getByText(/0% · Không đạt/).waitFor();
        if (await buttonNamed("Sửa").count() || await buttonNamed("Hoàn thành mục tiêu").count()) throw Error("Past day editable");
        await buttonNamed("Quay lại").click();
        await buttonNamed("Kỳ sau").click();
        await page.getByText("Đọc 10 trang sách",{exact:true}).waitFor();
        await buttonNamed("Xem lộ trình").click();
        await buttonNamed("Thêm mốc").click();
        if (
          (await page.getByLabel("Thuộc mục tiêu dài hạn").inputValue()) !== "g"
        )
          throw Error("Missing milestone link");
        await buttonNamed("Quay lại").click();
        await report("long", width);
        const finish = buttonNamed("Hoàn thành mục tiêu");
        if (!(await finish.isDisabled()))
          throw Error("completion is not locked");
        await buttonNamed("Hoàn thành Chạy thử đủ 5 km").click();
        await buttonNamed("Lưu tiến độ").click();
        limitReached = true;
        await buttonNamed("Đánh giá với AI").click();
        await page.getByText(/Bạn đã dùng hết 5 lượt/).waitFor();
        if (!await finish.isDisabled()) throw Error("Quota error unlocked goal");
        await buttonNamed("Đánh giá với AI").click();
        await page.getByText("Đủ căn cứ", { exact: false }).first().waitFor();
        await page.getByText("Còn 4/5 lượt AI hôm nay.").waitFor();
        await buttonNamed("Đánh giá lại").click();
        await page.getByText(/Thông tin chưa thay đổi.*không trừ lượt/).waitFor();
        await report("review", width);
        if (await finish.isDisabled()) throw Error("completion is locked");
        await finish.click();
        await buttonNamed("Lưu tiến độ").click();
        await page.locator("dialog").first().waitFor({ state: "hidden" });
        if (!goals[0].isCompleted) throw Error("Failed to complete goal");
        await buttonNamed("Thêm mục tiêu").click();
        const parentSelect = page.getByLabel("Thuộc mục tiêu tháng");
        await parentSelect.locator('option[value=""]').waitFor({state:"attached"});
        if (await parentSelect.locator('option[value="c"]').count()) throw Error("Completed month selectable");
        await buttonNamed("Theo tháng").click();
        const planSelect = page.getByLabel("Thuộc mục tiêu dài hạn");
        await planSelect.locator('option[value=""]').waitFor({state:"attached"});
        await page.getByRole("combobox", {name:"Thuộc mục tiêu dài hạn",disabled:false}).waitFor();
        if (await planSelect.locator('option[value="g"]').count()) throw Error("Completed plan selectable");
        await buttonNamed("Quay lại").click();
        await buttonNamed("Dài hạn").click();
        await page.getByText("Chạy liên tục 5 km",{exact:true}).click();
        await page.locator("dialog").getByText("Các mốc theo tháng").waitFor();
        if (await buttonNamed("Thêm mốc").count()) throw Error("Completed plan allows adding milestones");
      }
      if (name === "reflections") {
        await buttonNamed("Viết nhật ký").click();
        const dialog = page.locator("dialog");
        await dialog
          .getByLabel("Điều cần cải thiện")
          .fill("Mình thức quá khuya.");
        if (!(await buttonNamed("Lưu nhật ký").isDisabled()))
          throw Error("Missing improvement allowed");
        await dialog
          .getByLabel("Cách cải thiện lần sau")
          .fill("Tắt điện thoại lúc 22 giờ.");
        await buttonNamed("Việc tốt").click();
        await buttonNamed("Cần cải thiện").click();
        await report("journal-editor", width);
        await buttonNamed("Lưu nhật ký").click();
        await page.getByText("Đã hoàn tất", { exact: true }).waitFor();
        await page.getByText("Mình thức quá khuya.", { exact: false }).click();
        await dialog
          .getByLabel("Cách cải thiện lần sau")
          .fill("Đi ngủ trước 23 giờ.");
        await buttonNamed("Lưu thay đổi").click();
        await page.getByText("Lần sau · Đi ngủ trước 23 giờ.").waitFor();
        await buttonNamed("Xem lại nhật ký").click();
        await report("history", width);
        await buttonNamed("Kỳ trước").click();
        await page.getByRole("button",{name:/^Xem ngày /}).click();
        await page.getByText("Nhật ký đã khóa · Chỉ xem").waitFor();
        if (await buttonNamed("Viết nhật ký").count()) throw Error("Archived journal editable");
        await buttonNamed("Về hôm nay").click();
        await page.getByText("Lần sau · Đi ngủ trước 23 giờ.").click();
        page.once("dialog", (d) => d.accept());
        await buttonNamed("Xóa ghi chép").click();
        await page.getByText("Đã ghi 1/2 phần").waitFor();
        await buttonNamed("Viết nhật ký").click();
        await buttonNamed("Việc tốt").click();
        await dialog.getByLabel("Việc tốt đã làm").fill("Tưới cây giúp bạn");
        await buttonNamed("Lưu nhật ký").click();
        await page.getByText("Tưới cây giúp bạn").waitFor();
      }
      if (name === "settings") {
        await page.getByText("Nhắc việc qua email").click();
        await page.getByLabel("Nhắc tôi mỗi ngày").check();
        await page.getByLabel("Chọn giờ 24h").first().click();
        await checkClock("20:00");
        await rollTo("00:00");
        await rollTo("23:59");
        await rollTo("18:47");
        await wheels
          .nth(0)
          .getByRole("option", { name: "19", exact: true })
          .tap();
        await wheels
          .nth(1)
          .getByRole("option", { name: "48", exact: true })
          .tap();
        await checkClock("19:48");
        await page.locator(".tw-done").click();
        await trigger.click();
        await checkClock("19:48");
        await page.getByText("Xong", { exact: true }).scrollIntoViewIfNeeded();
        await report("clock", width);
        await page.getByText("Xong", { exact: true }).click();
        await page.getByText("Lưu lịch nhắc").scrollIntoViewIfNeeded();
        await report("mail", width);
        const request = page.waitForRequest(
          (r) => r.method() === "PATCH" && r.url().endsWith("/reminders"),
        );
        await page.getByText("Lưu lịch nhắc").click();
        const saved = (await request).postDataJSON();
        if (!saved.enabled || saved.time !== "19:48")
          throw Error("Reminder time did not match selection");
      }
      if (name === "budgets") {
        await page.getByText("Biểu đồ chi tiêu", { exact: true }).click();
        await page
          .locator(".recharts-surface:visible")
          .first()
          .scrollIntoViewIfNeeded();
        await report("chart", width);
        await page.getByText("Xem gợi ý chi tiêu của AI").click();
        limitReached = true;
        await page.getByText("Phân tích bằng AI").click();
        await page.getByText(/Bạn đã dùng hết 5 lượt/).waitFor();
        await page.getByText("Phân tích bằng AI").click();
        await page.getByText("Còn 3/5 lượt AI hôm nay.").waitFor();
        await page.getByText("Phân tích lại").click();
        await page.getByText(/Thông tin chưa thay đổi.*không trừ lượt/).waitFor();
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
        if ((await page.locator(".bottom a").count()) !== 5)
          throw Error("Missing tabs");
        await checkCategoryColor(
          page.locator(".pocket-row").filter({ hasText: "Cơm trưa" }),
          "rgb(180, 83, 9)",
        );
        await page.getByText("3.180.000đ", { exact: true }).waitFor();
        await page.getByText("Quét QR", { exact: true }).click();
        await page.locator(".qr-card").waitFor();
        await page.getByLabel("Quay lại").click();
        await page.locator(".pocket-hero").waitFor();
      }
    }
    await page.goto("http://127.0.0.1:5188/login");
    await page.locator(".auth-panel").waitFor();
    await report("login", width);
    await page.getByText("Quên mật khẩu?", { exact: true }).click();
    await report("password", width);
  }
  resetData();
  approved = false;
  const base = "http://127.0.0.1:5188/";
  const addExpense = page.getByRole("button", {
    name: "Ghi khoản chi",
    exact: true,
  });
  for (const width of [768, 1024, 1280, 1366, 1440]) {
    await page.setViewportSize({ width, height: width === 1366 ? 768 : 720 });
    for (const [route, selector] of [
      ["", ".desk-recent .pocket-row"],
      ["expenses", ".desk-ledger tbody"],
      ["reports", ".desk-share"],
      ["budgets", ".desk-budgets .row"],
      ["budgets?tab=categories", ".desk-categories .row"],
      ["goals", ".desk-goal"],
      ["reflections", ".desk-journal aside button"],
      ["settings", ".password-settings"],
    ]) {
      await page.goto(base + route);
      await page.locator(selector).first().waitFor();
      if (route === "expenses") await checkDailyTotal();
      if (await page.locator('a[href="/qr"],.qr-card,.pocket-dock').count())
        throw Error("Unexpected scanner or mobile dock");
      if (
        (await addExpense.count()) !==
        Number(
          [
            "",
            "expenses",
            "reports",
            "budgets",
            "budgets?tab=categories",
          ].includes(route),
        )
      )
        throw Error("Incorrect manual action count for " + route);
      const overflow = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            "body,main,.card,.scroll,.period,.topbar,button,nav a",
          ),
        ]
          .filter((e) => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2)
          .map((e) => [e.className, e.scrollWidth - e.clientWidth]),
      );
      if (overflow.length)
        throw Error(width + " " + route + JSON.stringify(overflow));
      if (width === 1366 && laptopOnly)
        await page.screenshot({
          path:
            "../tests/.qa-tools/laptop-" +
            (route.split("?")[1] ? "categories" : route || "home") +
            ".png",
        });
    }
    console.log("Laptop layout OK", width);
  }
  if (laptopOnly) {
    await page.setViewportSize({ width: 620, height: 720 });
    await page.goto(base + "qr");
    await page.locator(".pocket-ledger").waitFor();
    if (await page.locator('a[href="/qr"]').count())
      throw Error("Scanner on narrow desktop");
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(base + "qr");
  await page.locator(".desk-ledger").waitFor();
  if (new URL(page.url()).pathname !== "/expenses")
    throw Error("Scanner accessible");
  await addExpense.click();
  const entry = page.locator("dialog[open] .expense-entry");
  await entry.waitFor();
  if (
    !(await entry
      .locator('input[inputmode="numeric"]')
      .evaluate((el) => el === document.activeElement))
  )
    throw Error("Amount not focused");
  await page.keyboard.type("75000");
  await entry.locator("select[name=categoryId]").selectOption("0");
  await entry.locator("input[name=description]").fill("Ăn trưa");
  await entry.locator("input[type=time]").fill("14:37");
  if (laptopOnly)
    await page.screenshot({ path: "../tests/.qa-tools/laptop-add.png" });
  const posted = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/transactions"),
  );
  await entry.locator("button[type=submit]").click();
  const saved = (await posted).postDataJSON();
  if (
    saved.direction !== "out" ||
    saved.amount !== 75000 ||
    saved.categoryId !== "0" ||
    new Date(saved.transactionDate).getHours() !== 14 ||
    new Date(saved.transactionDate).getMinutes() !== 37
  )
    throw Error("Manual entry mismatch");
  await entry.waitFor({ state: "hidden" });
  await page.goto(base + "reports");
  await page.locator("a.desk-share").first().click();
  await page.locator(".desk-ledger tbody").waitFor();
  if ((await page.getByLabel("Lọc danh mục").inputValue()) !== "0")
    throw Error("Category link");
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto("http://127.0.0.1:5188/");
  await page.locator(".desktop .desk-overview").waitFor();
  if (await page.locator(".pocket-dock").count())
    throw Error("Mobile navigation visible on desktop");
  await page.locator('.sidebar a[href="/budgets"]').click();
  await page.getByRole("button", { name: "Danh mục", exact: true }).click();
  await page
    .locator(".desk-categories .row")
    .filter({ hasText: category.name })
    .getByRole("button", { name: "Sửa" })
    .click();
  await page.locator('dialog input[type="color"]').fill("#7c3aed");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.locator(".sidebar .brand").click();
  for (const selector of [".desk-recent .pocket-row", ".desk-meter"]) {
    const rows = page.locator(selector);
    await checkCategoryColor(
      rows.filter({ hasText: category.name }),
      "rgb(124, 58, 237)",
    );
    await checkCategoryColor(
      rows.filter({ hasText: "Ăn uống" }),
      "rgb(180, 83, 9)",
    );
  }
  goals.push(
    {...goal, id:"failed", scope:"monthly", periodKey:month, title:"Mốc không đạt", completionPercent:0, incompleteReason:"Bận"},
    {...goal, id:"finished", scope:"monthly", periodKey:month, title:"Mốc đã xong", isCompleted:true},
  );
  goals.find(g => g.id === "read").parentId = "failed";
  await page.goto("http://127.0.0.1:5188/goals");
  await page.locator(".desktop .goal-toolbar").first().waitFor();
  await page
    .getByRole("button", { name: "Thêm mục tiêu", exact: true })
    .click();
  await page.getByRole("dialog", { name: "Thêm mục tiêu" }).waitFor();
  const monthSelect = page.getByRole("combobox",{name:"Mục tiêu tháng",disabled:false});
  await monthSelect.locator('option[value="c"]').waitFor({state:"attached"});
  if (await monthSelect.locator('option[value="failed"],option[value="finished"]').count())
    throw Error("Closed month selectable on laptop");
  await page.getByLabel("Đóng", { exact: true }).click();
  await page.getByRole("button",{name:"Sửa Đọc 10 trang sách"}).click();
  if (await monthSelect.inputValue() !== "failed" || await monthSelect.locator('option[value="failed"]').innerText() !== "Giữ liên kết hiện tại")
    throw Error("Missing prior parent placeholder");
  await page.getByLabel("Tiêu đề").fill("Đọc 12 trang sách");
  await page.getByRole("button",{name:"Lưu mục tiêu"}).click();
  await page.getByText("Đọc 12 trang sách",{exact:true}).waitFor();
  if (goals.find(g => g.id === "read").parentId !== "failed") throw Error("Lost historical parent");
  await page.locator(".desk-goals nav button").last().click();
  const complete = page.getByRole("button", {
    name: "Đổi trạng thái Chạy liên tục 5 km",
  });
  await complete.waitFor();
  await page.locator(".desk-goal").getByText("Hoàn thành 2/3 mục tiêu · 67%").waitFor();
  if (!(await complete.isDisabled())) throw Error("Long term goal gate");
  await page.goto("http://127.0.0.1:5188/reflections");
  const goodEntry = page.getByLabel("Việc tốt đã làm");
  await goodEntry.fill("Tưới cây");
  await page.getByRole("button", { name: /^Cần cải thiện/ }).click();
  await page.getByLabel("Điều chưa tốt trong ngày").fill("Ngủ muộn");
  await page.getByLabel("Cách cải thiện lần sau").fill("Đặt giờ đi ngủ");
  await page.getByRole("button", { name: "Ghi lại" }).click();
  await page.getByText("Ngủ muộn", { exact: true }).waitFor();
  await page.getByRole("button", { name: /^Việc tốt/ }).click();
  if ((await goodEntry.inputValue()) !== "Tưới cây")
    throw Error("Journal draft lost on tab change");
  await page.getByRole("button", { name: "Ghi lại" }).click();
  await page.getByRole("button", { name: "Sửa Tưới cây" }).click();
  await goodEntry.fill("Tưới hoa");
  await page.getByRole("button", { name: "Lưu chỉnh sửa" }).click();
  await page.getByText("Tưới hoa", { exact: true }).waitFor();
  await page.getByRole("button",{name:"Kỳ trước"}).click();
  await page.getByText(/Nhật ký đã khóa/).first().waitFor();
  if(await goodEntry.count()) throw Error("Archived journal editable");
  await page.goto("http://127.0.0.1:5188/expenses");
  await checkDailyTotal();
  await page.goto("http://127.0.0.1:5188/goals");
  await page.getByLabel("Chọn ngày",{exact:true}).fill(yesterday);
  await page.getByText("Bỏ lỡ đánh giá").waitFor();
  if (await page.locator(".desk-goal button").count()) throw Error("Yesterday goal editable");
  await page.getByLabel("Chọn ngày",{exact:true}).fill("2020-01-01");
  await page.getByText("Kỳ đã khóa · Chỉ xem mục tiêu").waitFor();
  if(await page.getByRole("button",{name:"Thêm mục tiêu"}).count()) throw Error("Archived goal editable");
} finally {
  await browser?.close();
  await server.close();
}
