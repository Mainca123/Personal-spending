import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { apiClient } from "../../lib/api";
import { refreshResources } from "../../lib/data";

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
  steps?: { total: number; done: number };
  milestones?: { total: number; completed: number };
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
  // Keep server-confirmed rows in cache. A later tap takes precedence while
  // earlier requests for the same row are being sent in order.
  const pending = useMutationState({
    filters: {
      mutationKey: scope ? ["toggle-goal", scope] : ["toggle-goal"],
      status: "pending",
    },
    select: (mutation) =>
      [
        mutation.options.mutationKey?.[2],
        mutation.state.variables as boolean,
      ] as const,
  });
  const latest = new Map(pending);
  return {
    ...query,
    data: !latest.size
      ? query.data
      : query.data?.map((row) =>
          latest.has(row.id)
            ? { ...row, isCompleted: latest.get(row.id)! }
            : row,
        ),
  };
}

export function useToggle(goal: Goal) {
  const client = useQueryClient();
  const filter = { queryKey: ["goals", goal.scope] };
  return useMutation({
    mutationKey: ["toggle-goal", goal.scope, goal.id],
    scope: { id: "toggle-goal-" + goal.id },
    mutationFn: (done: boolean) =>
      apiClient.patch<Goal>("/goals/" + goal.id + "/toggle", {
        isCompleted: done,
      }),
    onMutate: () =>
      Promise.all([
        client.cancelQueries(filter),
        client.cancelQueries({ queryKey: goalTreeKey }),
      ]),
    onSuccess: (confirmed) => {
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
