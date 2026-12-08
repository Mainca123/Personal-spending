import { env } from "./env";
export const money = (n: number) =>
  new Intl.NumberFormat("vi-VN").format(n) + "đ";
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
export const dateTime = (s: string) =>
  new Date(s).toLocaleString("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: env.timezone,
  });
// datetime-local uses the device timezone, paired with new Date(value) on submit.
export function inputDate(d = new Date()) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
