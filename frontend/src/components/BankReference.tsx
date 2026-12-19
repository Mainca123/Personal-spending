import type { Transaction } from "../lib/types";

export function BankReference({ tx }: { tx: Transaction }) {
  const code = tx.sepayReference?.trim();
  if (tx.status !== "confirmed" || !code) return null;
  return <small className="bank-reference">Mã GD · {code}</small>;
}
