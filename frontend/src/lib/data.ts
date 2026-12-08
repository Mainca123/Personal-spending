import { useMutation, useQuery, QueryClient } from "@tanstack/react-query";
import { create } from "zustand";
import { apiClient, useAuth } from "./api";
import { monthKey } from "./format";
import { dateKey } from "./format";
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
    queryKey: [id, path],
    queryFn: () => apiClient.get<T>(path),
    enabled: !!id,
  });
}
export function useWrite<T = void>(
  action: (values: T) => Promise<unknown>,
  done?: () => void,
) {
  return useMutation({
    mutationFn: action,
    onSuccess: () => {
      void client.invalidateQueries();
      done?.();
    },
  });
}
