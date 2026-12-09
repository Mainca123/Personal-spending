import { afterEach, describe, expect, it, vi } from "vitest";
import { client, dataKey, refreshResources } from "./data";
import { currencyDigits, formatCurrencyInput } from "./format";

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
  it("refetches cached pages and dashboard data across periods after a write", async () => {
    const paths = [
      "/transactions?month=2026-12&limit=5",
      "/transactions?month=2026-11&page=2",
      "/stats/overview?month=2026-12",
      "/budgets?month=2026-12",
      "/savings?month=2026-12",
      "/savings?month=2026-11",
      "/categories",
    ];
    let revision = 1;
    const bankQuery = vi.fn(async () => []);
    await client.fetchQuery({
      queryKey: dataKey("/banks/accounts", "user"),
      queryFn: bankQuery,
    });
    const keys = paths.map((path) => dataKey(path, "user"));
    await Promise.all(
      keys.map((queryKey) =>
        client.fetchQuery({
          queryKey,
          queryFn: async () => revision,
        }),
      ),
    );
    revision++;
    await refreshResources();
    expect(keys.map((key) => client.getQueryData(key))).toEqual(
      paths.map(() => 2),
    );
    expect(bankQuery).toHaveBeenCalledTimes(1);
  });
});
