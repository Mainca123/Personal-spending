import { env } from "./env";
const dongFormatter = new Intl.NumberFormat("vi-VN");
export const currencyDigits = (text: string) =>
  text.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
export const formatCurrencyInput = (digits: string) =>
  digits ? dongFormatter.format(BigInt(digits)) : "";
export const money = (n: number) => dongFormatter.format(n) + "đ";
const local = new Intl.DateTimeFormat("sv-SE", {
  timeZone: env.timezone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export const dateKey = (d = new Date()) => local.format(d).slice(0, 10);
export const monthKey = (d = new Date()) => dateKey(d).slice(0, 7);
export function firstOpenMonth(today = dateKey()) {
  const first = new Date(today.slice(0, 7) + "-01T00:00:00Z");
  first.setUTCMonth(first.getUTCMonth() - 1);
  return first.toISOString().slice(0, 7);
}
export const periodLocked = (period?: string | null) =>
  !!period && period.slice(0, 7) < firstOpenMonth();
export const expenseLocked = (iso: string) => periodLocked(monthKey(new Date(iso)));
const dateTimeFormatter = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  hour12: false,
  timeZone: env.timezone,
});
export const dateTime = (s: string) => dateTimeFormatter.format(new Date(s));
// datetime-local uses the device timezone, paired with new Date(value) on submit.
export function inputDate(d = new Date()) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
