import { randomInt } from "node:crypto";

export function makeHandle(fullName: string): string {
  const base = fullName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  const slug = base || "user";
  return `${slug}-${randomInt(1000, 10000)}`;
}

/** Split integer VND amount evenly, adding +1 VND to the first remainder members. */
export function splitAmountEvenly(
  amount: number,
  memberIds: string[],
): Record<string, number> {
  if (!Number.isSafeInteger(amount) || amount <= 0 || !memberIds.length) {
    throw new Error("Invalid split input");
  }
  const shares: Record<string, number> = {};
  const base = Math.floor(amount / memberIds.length);
  let remainder = amount - base * memberIds.length;
  for (const id of memberIds) {
    shares[id] = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
  }
  return shares;
}
