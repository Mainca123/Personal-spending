import { useMutation, useQuery, QueryClient } from "@tanstack/react-query";
import { create } from "zustand";
import { apiClient, useAuth } from "./api";
import { dateKey, monthKey } from "./format";
import type { Reflection, SavingsSummary } from "./types";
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
export function useGoalSummary(month: string) {
  const day = dateKey();
  return useQuery({
    queryKey: ["goals", "summary", day, month],
    queryFn: () =>
      apiClient.get<{ daily: { total: number; completed: number } }>(
        "/goals/summary?date=" + day + "&month=" + month,
      ),
  });
}
export function useData<T>(path: string) {
  const id = useAuth((s) => s.session?.user.id);
  return useQuery({
    queryKey: dataKey(path, id),
    queryFn: () => apiClient.get<T>(path),
    enabled: !!id,
  });
}
export function dataKey(path: string, userId: string | undefined) {
  const resource = path.slice(1).split(/[/?]/, 1)[0];
  return [resource, userId, path];
}
export function useSavings(month: string) {
  return useData<SavingsSummary>("/savings?month=" + month);
}
const financeResources = ["transactions", "stats", "budgets", "categories", "savings"];
export async function refreshResources(resources = financeResources) {
  await Promise.all(
    resources.map(async (resource) => {
      const queryKey = [resource];
      await client.cancelQueries({ queryKey });
      await client.invalidateQueries({ queryKey, refetchType: "all" });
    }),
  );
}
export function useWrite<T = void>(
  action: (values: T) => Promise<unknown>,
  done?: () => void,
  resources = financeResources,
) {
  return useMutation({
    mutationFn: action,
    onSuccess: async () => {
      await refreshResources(resources);
      done?.();
    },
  });
}
