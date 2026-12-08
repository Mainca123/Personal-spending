const positive = (value: string, fallback: number) => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
};
export const env = {
  apiBase: import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "") || "/api/v1",
  appName: import.meta.env.VITE_APP_NAME || "Quản Lý Chi Tiêu",
  timezone: import.meta.env.VITE_DEFAULT_TIMEZONE || "Asia/Ho_Chi_Minh",
  pollInterval: positive(import.meta.env.VITE_SEPAY_POLL_INTERVAL_MS, 2000),
  pollAttempts: positive(import.meta.env.VITE_SEPAY_POLL_MAX_ATTEMPTS, 3),
};
