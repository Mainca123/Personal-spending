import { client, upsertById } from "../../lib/data";
import type { Envelope } from "../../lib/api";
import { dateKey, monthKey } from "../../lib/format";
import type { Transaction } from "../../lib/types";

type TransactionList = Transaction[] | Envelope<Transaction[]>;

function matches(row: Transaction, filters: URLSearchParams) {
  const month = filters.get("month");
  const direction = filters.get("direction");
  const category = filters.get("categoryId");
  const status = filters.get("status");
  const search = filters.get("search")?.toLowerCase();
  return (
    (!month || month === monthKey(new Date(row.transactionDate))) &&
    (!direction || direction === row.direction) &&
    (!category || category === row.categoryId) &&
    (!status || status === row.status) &&
    (!search ||
      row.description?.toLowerCase().includes(search) ||
      row.sepayReference?.toLowerCase().includes(search))
  );
}

export function updateExpenseLists(
  userId: string,
  previous?: Transaction,
  saved?: Transaction,
) {
  const lists = client.getQueriesData<TransactionList>({
    queryKey: ["transactions", userId],
    type: "active",
  });
  for (const [key, list] of lists) {
    if (!list || typeof key[2] !== "string") continue;
    const filters = new URLSearchParams(key[2].split("?")[1]);
    const rows = Array.isArray(list) ? list : list.data;
    const id = saved?.id ?? previous?.id;
    const visible = rows.some((row) => row.id === id);
    const wasIncluded =
      visible || Boolean(previous && matches(previous, filters));
    const isIncluded = Boolean(saved && matches(saved, filters));
    if (!wasIncluded && !isIncluded) continue;

    let next = rows;
    if (
      saved &&
      isIncluded &&
      (visible || Number(filters.get("page") ?? 1) === 1)
    ) {
      next = upsertById(rows, saved)
        .sort(
          (a, b) =>
            Date.parse(b.transactionDate) - Date.parse(a.transactionDate),
        )
        .slice(0, Number(filters.get("limit") ?? Infinity));
    } else if (visible) {
      next = rows.filter((row) => row.id !== id);
    }
    if (Array.isArray(list)) {
      client.setQueryData(key, next);
    } else {
      const totalChange = Number(isIncluded) - Number(wasIncluded);
      const dailyTotals = list.meta?.dailyTotals && {
        ...list.meta.dailyTotals,
      };
      function adjust(row: Transaction | undefined, sign: number) {
        if (
          !dailyTotals ||
          row?.status !== "confirmed" ||
          row.direction !== "out"
        )
          return;
        const day = dateKey(new Date(row.transactionDate));
        dailyTotals[day] = (dailyTotals[day] ?? 0) + sign * row.amount;
      }
      if (wasIncluded) adjust(previous, -1);
      if (isIncluded) adjust(saved, 1);
      client.setQueryData(key, {
        ...list,
        data: next,
        meta: list.meta && {
          ...list.meta,
          ...(dailyTotals && { dailyTotals }),
          total: Math.max(0, list.meta.total + totalChange),
        },
      });
    }
  }
}
