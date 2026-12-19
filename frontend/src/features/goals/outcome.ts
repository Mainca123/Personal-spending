import { dateKey, periodLocked } from "../../lib/format";
import type { Goal } from "./data";

export const goalPercent = (g: Goal) =>
  g.isCompleted ? 100 : (g.completionPercent ?? 0);

export function grade(percent: number) {
  if (percent === 100) return "Hoàn thành xuất sắc";
  if (percent >= 75) return "Hoàn thành tốt";
  if (percent >= 50) return "Hoàn thành khá";
  if (percent > 0) return "Có hoàn thành";
  return "Không đạt";
}

export const goalLocked = (period?: string | null, day = dateKey()) =>
  period?.length === 10 ? period !== day : periodLocked(period);

export const canPlan = (period?: string | null, day = dateKey()) =>
  period?.length === 10 ? period >= day : !periodLocked(period);

export function goalResult(g: Goal, day = dateKey()) {
  const rated = g.isCompleted || g.incompleteReason != null;
  const missed =
    !rated && g.scope === "daily" && !!g.periodKey && g.periodKey < day;
  if (!rated && !missed) return null;
  const percent = goalPercent(g);
  return { percent, missed, label: percent + "% · " + grade(percent) };
}

// A daily result closes the entry. Longer plans still require full achievement.
export function isClosed(g: Goal) {
  return g.scope === "daily" ? !!goalResult(g) : g.isCompleted;
}

// An untouched goal also starts at zero. Only an explicit zero closes it.
export function canReceiveChildren(g: Goal) {
  if (g.scope === "daily") return false;
  const result = goalResult(g);
  return !result || (result.percent > 0 && result.percent < 100);
}
