export function budgetUsage(
  amountLimit: number,
  spentAmount: number,
  warnThreshold: number,
) {
  const percent = (spentAmount * 100) / amountLimit;
  return {
    spentAmount,
    remainingAmount: amountLimit - spentAmount,
    percentUsed: Math.round(percent * 100) / 100,
    alertLevel:
      percent >= 100
        ? "exceeded"
        : percent >= warnThreshold
          ? "warning"
          : "safe",
  };
}
