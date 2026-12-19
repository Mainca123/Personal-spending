import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { client, dataKey, refreshResources, useWrite } from "./data";
import { currencyDigits, formatCurrencyInput, firstOpenMonth } from "./format";
import type { Transaction } from "./types";
import { updateExpenseLists } from "../features/expenses/cache";

it("keeps the previous calendar month open across the year boundary", () => {
  expect(firstOpenMonth("2027-01-31")).toBe("2026-12");
  expect(firstOpenMonth("2028-03-01")).toBe("2028-02");
});
describe("currency input", () => {
  it.each([
    ["", "", ""],
    ["0", "0", "0"],
    ["00010.000", "10000", "10.000"],
    ["1.500.000 đ", "1500000", "1.500.000"],
    ["9007199254740993", "9007199254740993", "9.007.199.254.740.993"],
  ])("preserves the digits of %j while grouping", (text, digits, display) => {
    expect(currencyDigits(text)).toBe(digits);
    expect(formatCurrencyInput(digits)).toBe(display);
    expect(currencyDigits(display)).toBe(digits);
  });
});

describe("finance cache", () => {
  afterEach(() => client.clear());
  it("refetches active transaction resources and marks inactive periods stale", async () => {
    const current = dataKey("/budgets?month=2026-12", "user");
    const previous = dataKey("/budgets?month=2026-11", "user");
    const categories = dataKey("/categories", "user");
    const load = vi.fn(async () => 2);
    for (const queryKey of [current, previous, categories]) {
      await client.fetchQuery({ queryKey, queryFn: load });
    }
    const active = new QueryObserver(client, { queryKey: current, queryFn: load });
    const unsubscribe = active.subscribe(() => {});
    load.mockClear();
    await refreshResources();
    expect(load).toHaveBeenCalledTimes(1);
    expect(client.getQueryState(current)?.isInvalidated).toBe(false);
    expect(client.getQueryState(previous)?.isInvalidated).toBe(true);
    expect(client.getQueryState(categories)?.isInvalidated).toBe(false);
    unsubscribe();
  });

  it("closes and applies the write response while the active refetch is pending", async () => {
    const queryKey = dataKey("/categories", "user");
    client.setQueryData(queryKey, "before");
    let finishRefetch!: (value: string) => void;
    const active = new QueryObserver(client, {
      queryKey,
      queryFn: () => new Promise<string>((resolve) => { finishRefetch = resolve; }),
    });
    const unsubscribe = active.subscribe(() => {});
    const close = vi.fn();
    let save!: (name: string) => Promise<string>;
    function Form() {
      save = useWrite(async (name: string) => name, close, ["categories"], (saved) => {
        client.setQueryData(queryKey, saved);
      }).mutateAsync;
      return null;
    }
    renderToString(createElement(QueryClientProvider, { client }, createElement(Form)));
    await save("saved");
    expect(close).toHaveBeenCalledOnce();
    expect(client.getQueryData(queryKey)).toBe("saved");
    expect(client.getQueryState(queryKey)?.fetchStatus).toBe("fetching");
    finishRefetch("reconciled");
    await vi.waitFor(() => expect(client.getQueryData(queryKey)).toBe("reconciled"));
    unsubscribe();
  });

  it("applies expense writes to matching filtered pages and the dashboard list", () => {
    const month = "/transactions?month=2026-12&direction=out";
    const paged = [...dataKey(month + "&categoryId=food&page=1&limit=20", "user"), "paginated"];
    const recent = dataKey(month + "&limit=5", "user");
    const meta = { page: 1, limit: 20, total: 0, dailyTotals: {"2026-12-01":0} };
    client.setQueryData(paged, { data: [], meta });
    client.setQueryData(recent, []);
    const observers = [paged, recent].map((queryKey) =>
      new QueryObserver(client, { queryKey }).subscribe(() => {}),
    );
    const lunch: Transaction = {
      id: "1", amount: 50, description: "Lunch", categoryId: "food", bankAccountId: null,
      transactionDate: "2026-12-01T10:00:00Z", direction: "out", status: "confirmed", source: "manual",
    };
    updateExpenseLists("user", undefined, lunch);
    expect(client.getQueryData(paged)).toEqual({ data: [lunch], meta: { ...meta, total: 1, dailyTotals: {"2026-12-01":50} } });
    expect(client.getQueryData(recent)).toEqual([lunch]);
    const edited = { ...lunch, categoryId: "other" };
    updateExpenseLists("user", lunch, edited);
    expect(client.getQueryData(paged)).toEqual({ data: [], meta });
    expect(client.getQueryData(recent)).toEqual([edited]);
    updateExpenseLists("user", edited);
    expect(client.getQueryData(recent)).toEqual([]);
    observers.forEach((unsubscribe) => unsubscribe());
  });
});
