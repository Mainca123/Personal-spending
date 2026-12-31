export function budgetUsage(
  amountLimit: number,
  spentAmount: number,
  warnThreshold: number,
  budgetType: "max" | "min" = "max",
) {
  const percent = (spentAmount * 100) / amountLimit;
  let alertLevel: "safe" | "warning" | "exceeded";
  if (budgetType === "min") {
    alertLevel = spentAmount >= amountLimit ? "safe" : "warning";
  } else {
    alertLevel =
      spentAmount >= amountLimit
        ? "exceeded"
        : spentAmount * 100 >= warnThreshold * amountLimit
          ? "warning"
          : "safe";
  }
  return {
    spentAmount,
    remainingAmount: amountLimit - spentAmount,
    percentUsed: Math.round(percent * 100) / 100,
    alertLevel,
  };
}
