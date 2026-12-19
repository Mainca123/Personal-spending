import { expect, it } from "vitest";
import type { Goal } from "./data";
import {
  grade,
  goalResult,
  goalLocked,
  canPlan,
  canReceiveChildren,
} from "./outcome";

const daily: Goal = {
  id: "1",
  scope: "daily",
  periodKey: "2026-12-31",
  title: "Đọc sách",
  parentId: null,
  priority: 1,
  note: null,
  isCompleted: false,
  completionPercent: 0,
};
it("distinguishes missing, explicit zero and future entries at the year boundary", () => {
  expect(goalResult(daily, "2026-12-30")).toBeNull();
  expect(goalResult(daily, "2026-12-31")).toBeNull();
  expect(goalResult(daily, "2027-01-01")).toEqual({
    percent: 0,
    label: "0% · Không đạt",
    missed: true,
  });
  expect(
    goalResult({ ...daily, incompleteReason: "Bận" }, "2027-01-01"),
  ).toMatchObject({ percent: 0, missed: false });
  expect(
    goalResult(
      { ...daily, completionPercent: 55, incompleteReason: "Bận" },
      "2027-01-01",
    ),
  ).toMatchObject({ percent: 55, missed: false });
  expect(
    goalResult({ ...daily, isCompleted: true }, "2027-01-01")?.percent,
  ).toBe(100);
  expect(
    goalResult(
      { ...daily, scope: "monthly", periodKey: "2026-12" },
      "2027-01-01",
    ),
  ).toBeNull();
});
it("only allows editing on the scheduled day", () => {
  expect(goalLocked(daily.periodKey, "2026-12-30")).toBe(true);
  expect(canPlan(daily.periodKey, "2026-12-30")).toBe(true);
  expect(goalLocked(daily.periodKey, "2026-12-31")).toBe(false);
  expect(goalLocked(daily.periodKey, "2027-01-01")).toBe(true);
  expect(canPlan(daily.periodKey, "2027-01-01")).toBe(false);
});
it("allows only new and ongoing plans as parent choices", () => {
  for (const scope of ["monthly", "long_term"] as const) {
    const parent = {
      ...daily,
      scope,
      periodKey: scope === "monthly" ? "2026-12" : null,
    };
    expect(canReceiveChildren(parent)).toBe(true);
    expect(canReceiveChildren({ ...parent, incompleteReason: "Bận" })).toBe(
      false,
    );
    expect(
      canReceiveChildren({
        ...parent,
        completionPercent: 60,
        incompleteReason: "Bận",
      }),
    ).toBe(true);
    expect(canReceiveChildren({ ...parent, isCompleted: true })).toBe(false);
  }
});
it("grades at the boundaries of the five achievement levels", () => {
  expect([0, 1, 49, 50, 74, 75, 99, 100].map(grade)).toEqual([
    "Không đạt",
    "Có hoàn thành",
    "Có hoàn thành",
    "Hoàn thành khá",
    "Hoàn thành khá",
    "Hoàn thành tốt",
    "Hoàn thành tốt",
    "Hoàn thành xuất sắc",
  ]);
});
