import { useMutation, useQuery, QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { apiClient, useAuth } from "./api";
import { dateKey, monthKey } from "./format";
import type { Reflection } from "./types";
export const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 30000, retry: false } },
});
export const usePeriod = create<{ month: string }>(() => ({
  month: monthKey(),
}));
export function useTodayReflection() {
  const day = dateKey();
  return useQuery({
    queryKey: ["reflections", "day", day],
    queryFn: () => apiClient.get<Reflection>("/reflections?date=" + day),
  });
}
type GoalCount = {
  total: number;
  completed: number;
  percent?: number;
  rated?: number;
  missed?: number;
};
export function useGoalDay() {
  const [day, setDay] = useState(() => dateKey());
  useEffect(() => {
    const check = () => {
      const now = dateKey();
      if (day === now) return;
      setDay(now);
      void client.invalidateQueries({ queryKey: ["goals"] });
    };
    const timer = window.setInterval(check, 15000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [day]);
  return day;
}
export function useGoalSummary(month: string, selected?: string) {
  const today = useGoalDay();
  const day = selected ?? today;
  return useQuery({
    queryKey: ["goals", "summary", day, month],
    queryFn: () =>
      apiClient.get<Record<"daily" | "monthly" | "longTerm", GoalCount>>(
        "/goals/summary?date=" + day + "&month=" + month,
      ),
  });
}
export function useDataKey(path: string) {
  const id = useAuth((s) => s.session?.user.id);
  return dataKey(path, id);
}
export function useData<T>(path: string) {
  const queryKey = useDataKey(path);
  const [, userId] = queryKey;
  return useQuery({
    queryKey,
    queryFn: () => apiClient.get<T>(path),
    enabled: !!userId,
  });
}
export function dataKey(path: string, userId: string | undefined) {
  const resource = path.slice(1).split(/[/?]/, 1)[0];
  return [resource, userId, path];
}
export function upsertById<T extends { id: string }>(rows: T[], item: T): T[] {
  return rows.some((row) => row.id === item.id)
    ? rows.map((row) => (row.id === item.id ? item : row))
    : [...rows, item];
}
export const transactionResources = ["transactions", "stats", "budgets"];
export async function refreshResources(resources = transactionResources) {
  await Promise.all(
    resources.map(async (resource) => {
      const queryKey = [resource];
      // Active refetches with data restart automatically. An older initial
      // load or unmounted request could otherwise clear the invalidation.
      await client.cancelQueries({
        queryKey,
        fetchStatus: "fetching",
        predicate: (query) =>
          !query.isActive() || query.state.data === undefined,
      });
      await client.invalidateQueries({ queryKey, refetchType: "active" });
    }),
  );
}
export function useWrite<T = void, Result = unknown>(
  action: (values: T) => Promise<Result>,
  done?: () => void,
  resources = transactionResources,
  updateCache?: (result: Result, values: T) => void,
) {
  return useMutation({
    mutationFn: action,
    onMutate: () => useAuth.getState().session?.user.id,
    onSuccess: (result, values, userId) => {
      if (useAuth.getState().session?.user.id !== userId) return;
      done?.();
      updateCache?.(result, values);
      void refreshResources(resources);
    },
  });
}
