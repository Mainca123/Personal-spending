import { expect, it } from "vitest";
import { budgetUsage } from "../src/utils/budget-alert.js";
import { score } from "../src/utils/reflection-engine.js";
it.each([
  [7999, "safe"],
  [8000, "warning"],
  [9999, "warning"],
  [10000, "exceeded"],
  [15000, "exceeded"],
] as const)("budget threshold at %i", (amount, level) => {
  expect(budgetUsage(10000, amount, 80).alertLevel).toBe(level);
});
it("awards each streak milestone once and resets after a gap", () => {
  const entries = Array.from({ length: 30 }, (_, i) => ({
    id: String(i),
    type: "good",
    logDate: "2026-01-" + String(i + 1).padStart(2, "0"),
  }));
  expect(score(entries).stats).toMatchObject({
    totalPoints: 505,
    currentStreak: 30,
    longestStreak: 30,
  });
  expect(
    score([...entries, { id: "31", type: "good", logDate: "2026-02-02" }])
      .stats,
  ).toMatchObject({ totalPoints: 515, currentStreak: 1, longestStreak: 30 });
});
