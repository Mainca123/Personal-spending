import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../lib/api";

export type Kind = "good" | "bad";
export interface Item {
  id: string;
  content: string;
  improvementPlan?: string | null;
}
export interface Stats {
  totalPoints: number;
  currentStreak: number;
  longestStreak: number;
  lastQualifiedDate: string | null;
}
export interface Journal {
  date: string;
  good: Item[];
  bad: Item[];
  stats: Stats;
  isGoodQualified: boolean;
  isDayComplete: boolean;
}
export interface HistoryDay {
  date: string;
  goodCount: number;
  badCount: number;
  isQualified: boolean;
  isComplete: boolean;
}
export const journalKey = (date: string) =>
  ["reflections", "day", date] as const;
export const historyKey = (month: string) =>
  ["reflections", "history", month] as const;
export function useJournal(date: string) {
  return useQuery({
    queryKey: journalKey(date),
    queryFn: () => apiClient.get<Journal>("/reflections?date=" + date),
  });
}
