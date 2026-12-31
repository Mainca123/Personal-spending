export interface User {
  id: string;
  email: string;
  fullName: string;
  nameChangedAt?: string | null;
  handle?: string | null;
  avatarUrl?: string | null;
  role: "user" | "admin";
}
export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
}
export interface Bank {
  code: string;
  bin: string;
  shortName: string;
  fullName: string;
  appId: string;
  requiresSevqr: boolean;
  supportsSepayOut: boolean;
}
export interface Account {
  id: string;
  bankCode: string;
  bank: Bank;
  accountNumber: string;
  accountHolder: string;
  nickname?: string;
  isDefault: boolean;
  sepayEnabled: boolean;
  sepayPrefix?: string | null;
}
export interface Budget {
  id: string;
  categoryId: string | null;
  categoryName?: string;
  budgetType: "max" | "min";
  amountLimit: number;
  autoRenew: boolean;
  spentAmount: number;
  remainingAmount: number;
  percentUsed: number;
  warnThreshold: number;
  alertLevel: "safe" | "warning" | "exceeded";
}
export interface Budgets {
  overall: Budget | null;
  byCategory: Budget[];
}
export interface ReceiptItem {
  name: string;
  quantity?: number;
  amount: number;
}
export interface ReceiptDetails {
  merchant?: string;
  items: ReceiptItem[];
  note?: string;
}
export interface ScannedReceipt {
  amount: number;
  description: string;
  categoryId: string | null;
  transactionDate: string | null;
  receiptDetails: ReceiptDetails | null;
}
export interface Transaction {
  id: string;
  categoryId: string | null;
  bankAccountId: string | null;
  amount: number;
  description: string;
  receiptDetails?: ReceiptDetails | null;
  transactionDate: string;
  direction: "in" | "out";
  status: "confirmed" | "pending" | "cancelled";
  recipientName?: string;
  recipientAccount?: string;
  source: string;
  trackingCode?: string | null;
  sepayReference?: string | null;
}
export interface Overview {
  totalSpent: number;
  totalIncome: number;
  previousMonthSpent: number;
  spentChangePercent: number | null;
  overallBudget: Budget | null;
  categoryBudgets: Budget[];
  byCategory: {
    categoryId?: string | null;
    categoryName: string;
    color: string;
    total: number;
  }[];
  dailyTrend: { date: string; total: number }[];
}
export interface Reflection {
  stats: { currentStreak: number; totalPoints: number };
}
export const accountLabel = (a: Account) =>
  a.nickname || [a.bank.shortName, a.accountNumber].filter(Boolean).join(" · ");
