import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/api";
import { refreshResources } from "../../lib/data";
import { goalPercent, goalResult } from "./outcome";
import { notify } from "../../components/ui";

export type Scope = "daily" | "monthly" | "long_term";
export interface Goal {
  id: string;
  scope: Scope;
  periodKey: string | null;
  parentId: string | null;
  title: string;
  note: string | null;
  priority: number;
  isCompleted: boolean;
  completionPercent?: number;
  incompleteReason?: string | null;
  steps?: { total: number; done: number };
  milestones?: { total: number; completed: number; percent?: number };
  review?: {
    progress: number;
    ready: boolean;
    reason: string;
    nextStep: string;
  } | null;
}
export const goalsKey = (scope: Scope, period?: string) =>
  ["goals", scope, period ?? "all"] as const;

export const goalTreeKey = ["goals", "tree"] as const;
export function useGoals(scope?: Scope, period?: string, enabled = true) {
  const params = new URLSearchParams();
  if (scope) params.set("scope", scope);
  if (period) params.set(scope ? "periodKey" : "focus", period);
  const query = useQuery({
    queryKey: scope ? goalsKey(scope, period) : [...goalTreeKey, period],
    queryFn: () => apiClient.get<Goal[]>("/goals?" + params),
    enabled,
  });
  return query;
}
export const averageProgress = (rows: Goal[]) =>
  rows.length
    ? Math.round(
        rows.reduce((sum, goal) => sum + goalPercent(goal), 0) / rows.length,
      )
    : 0;

export function useToggle(goal: Goal) {
  const client = useQueryClient();
  const filter = { queryKey: ["goals", goal.scope] };
  return useMutation({
    mutationKey: ["toggle-goal", goal.scope, goal.id],
    scope: { id: "toggle-goal-" + goal.id },
    mutationFn: (progress: {
      completionPercent: number;
      incompleteReason: string | null;
    }) =>
      apiClient.patch<Goal>(
        "/goals/" + goal.id + "/toggle",
        progress.completionPercent === 100 ? { isCompleted: true } : progress,
      ),
    onMutate: () =>
      Promise.all([
        client.cancelQueries(filter),
        client.cancelQueries({ queryKey: goalTreeKey }),
      ]),
    onSuccess: (confirmed) => {
      const result = goalResult(confirmed);
      if (result) notify("Đã lưu " + result.label, { dismissOnAction: true });
      client.setQueriesData<Goal[]>({ queryKey: goalTreeKey }, (rows) =>
        rows?.map((row) => (row.id === goal.id ? confirmed : row)),
      );
      client.setQueriesData<Goal[]>(filter, (rows) =>
        rows?.map((g) => (g.id === goal.id ? confirmed : g)),
      );
    },
    onSettled: () => {
      if (client.isMutating({ mutationKey: ["toggle-goal"] }) === 1)
        void refreshResources(["goals"]);
    },
  });
}
