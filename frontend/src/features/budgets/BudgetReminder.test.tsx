import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import type { Budget } from "../../lib/types";
import { BudgetMeter } from "./BudgetMeter";
import { BudgetReminder } from "./BudgetReminder";

vi.mock("../../hooks/useDeviceType", () => ({
  useDeviceType: () => ({ mobile: false }),
}));

const minimum: Budget = {
  id: "1",
  categoryId: "1",
  categoryName: "Tiết kiệm",
  budgetType: "min",
  amountLimit: 10000,
  spentAmount: 4000,
  remainingAmount: 6000,
  percentUsed: 40,
  autoRenew: true,
  warnThreshold: 100,
  alertLevel: "safe",
};

afterEach(() => vi.useRealTimers());

function reminder(now: string, month: string, budgets: Budget[] = [], showLink = false) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(now));
  return renderToStaticMarkup(
    <MemoryRouter>
      <BudgetReminder month={month} budgets={budgets} showLink={showLink} />
    </MemoryRouter>,
  );
}

it("starts the new month at midnight in Vietnam and links to the budget editor page", () => {
  const now = "2026-12-31T17:00:00Z";
  expect(reminder(now, "2026-12")).toBe("");
  const banner = reminder(now, "2027-01", [], true);
  expect(banner).toContain("Đầu tháng mới rồi! Bạn chưa đặt ngân sách cho tháng này.");
  expect(banner).toContain('href="/budgets?tab=budgets"');
  expect(reminder(now, "2027-01")).not.toContain("<a ");
});

it.each([
  ["2028-02-05", "Đầu tháng mới rồi!"],
  ["2028-02-06", ""],
  ["2028-02-23", ""],
  ["2028-02-24", "Sắp hết tháng"],
  ["2028-02-29", "Sắp hết tháng"],
])("checks the reminder window on %s", (day, expected) => {
  const banner = reminder(day + "T12:00:00+07:00", "2028-02");
  if (expected) expect(banner).toContain(expected);
  else expect(banner).toBe("");
});

it("sums only unmet minimums and omits the banner once all minimums are met", () => {
  const now = "2026-12-30T12:00:00+07:00";
  const met = { ...minimum, spentAmount: 10000, percentUsed: 100, remainingAmount: 0 };
  const cap: Budget = { ...minimum, budgetType: "max" };
  expect(reminder(now, "2026-12", [met, cap])).toBe("");
  const banner = reminder(now, "2026-12", [
    minimum, { ...minimum, categoryName: "Học tập" }, met, cap,
  ]);
  expect(banner).toContain("Sắp hết tháng! Chưa đạt mức tối thiểu cho: Tiết kiệm, Học tập (còn thiếu 12.000đ).");
});

it("uses minimum progress for the meter regardless of spending-cap alerts", () => {
  const pending = renderToStaticMarkup(<BudgetMeter budget={minimum} />);
  expect(pending).toContain('<progress class="warning"');
  expect(pending).toContain("Đã đạt 4.000đ / Tối thiểu 10.000đ · Còn thiếu 6.000đ");
  expect(pending).toContain("Tự gia hạn");
  const achieved = renderToStaticMarkup(
    <BudgetMeter budget={{ ...minimum, spentAmount: 10000, remainingAmount: 0, percentUsed: 100, alertLevel: "exceeded" }} />,
  );
  expect(achieved).toContain('<progress class="safe"');
  expect(achieved).toContain("Đã đạt tối thiểu ✓");
  expect(achieved).toContain("Đã đạt 10.000đ / 10.000đ (100%+)");
});
