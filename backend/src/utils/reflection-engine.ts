const bonuses = new Map([
  [3, 15],
  [7, 40],
  [30, 150],
]);
export const rules = { goodMin: 1, goodMax: 5, badMin: 1, badMax: 2 };
type Entry = { id: string; logDate: string; type: string };
type Stats = {
  lastQualifiedDate: string | null;
  currentStreak: number;
  longestStreak: number;
  totalPoints: number;
};
type StartingDay = { date: string; good: number; bad: number; stats: Stats };
// Input is ordered by local date, creation time and id so backfills and deletes replay deterministically.
export function score(entries: Entry[], start?: StartingDay) {
  let good = start?.good ?? 0,
    bad = start?.bad ?? 0,
    date = start?.date ?? "";
  let { lastQualifiedDate, currentStreak, longestStreak, totalPoints } =
    start?.stats ?? {
      lastQualifiedDate: null,
      currentStreak: 0,
      longestStreak: 0,
      totalPoints: 0,
    };
  const awards = new Map<string, { points: number; streakBonus: number }>();
  for (const entry of entries) {
    if (entry.logDate !== date) {
      date = entry.logDate;
      good = 0;
      bad = 0;
    }
    let points = 0,
      streakBonus = 0;
    if (entry.type === "good") {
      good++;
      if (good === 1) {
        currentStreak =
          lastQualifiedDate &&
          Date.parse(date) - Date.parse(lastQualifiedDate) === 86400000
            ? currentStreak + 1
            : 1;
        longestStreak = Math.max(longestStreak, currentStreak);
        lastQualifiedDate = date;
        streakBonus = bonuses.get(currentStreak) ?? 0;
        points = 10 + (bad > 0 ? 5 : 0);
      } else points = 5;
    } else if (++bad === 1 && good > 0) points = 5;
    awards.set(entry.id, { points, streakBonus });
    totalPoints += points + streakBonus;
  }
  return {
    awards,
    stats: { totalPoints, currentStreak, longestStreak, lastQualifiedDate },
  };
}
