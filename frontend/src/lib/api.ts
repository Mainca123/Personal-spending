import { create } from "zustand";
import { env } from "./env";
import type { User } from "./types";
interface Session {
  accessToken: string;
  user: User;
}
export interface Envelope<T> {
  data: T;
  meta?: { page: number; limit: number; total: number; dailyTotals?: Record<string,number> };
}
const hintKey = "gon_user_hint";

function initialSession(): Session | null {
  try {
    const raw = localStorage.getItem(hintKey);
    if (raw === null) return null;
    const { id, email, fullName, role } = JSON.parse(raw);
    if (
      typeof id !== "string" || !id ||
      typeof email !== "string" || typeof fullName !== "string" ||
      (role !== "user" && role !== "admin")
    ) return null;
    return { accessToken: "", user: { id, email, fullName, role } };
  } catch {
    return null;
  }
}

export const useAuth = create<{ session: Session | null }>(() => ({
  session: initialSession(),
}));

function setSession(session: Session | null) {
  try {
    if (session) {
      const { id, email, fullName, role } = session.user;
      localStorage.setItem(hintKey, JSON.stringify({ id, email, fullName, role }));
    } else {
      localStorage.removeItem(hintKey);
    }
  } catch {
    // Authentication still works in memory when browser storage is unavailable.
  }
  useAuth.setState({ session });
}
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}
async function send<T>(
  path: string,
  method: string,
  body?: unknown,
  token?: string,
): Promise<Envelope<T>> {
  let response: Response;
  try {
    response = await fetch(env.apiBase + path, {
      method,
      credentials: "include",
      headers: {
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...(token && { Authorization: "Bearer " + token }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Không kết nối được máy chủ. Vui lòng thử lại.", 0);
  }
  const json = await response.json().catch(() => null);
  const paginatedList =
    method === "GET" &&
    json?.success === undefined &&
    Array.isArray(json?.data) &&
    Number.isInteger(json.meta?.page) &&
    Number.isInteger(json.meta?.limit) &&
    Number.isInteger(json.meta?.total);
  if (!response.ok || (json?.success !== true && !paginatedList))
    throw new ApiError(
      json?.error?.message || "Máy chủ chưa xử lý được yêu cầu.",
      response.status,
      json?.error?.code,
    );
  return json;
}
let refreshing: Promise<Session> | undefined;
export function refresh() {
  if (!refreshing) {
    const before = useAuth.getState().session;
    refreshing = send<Session>("/auth/refresh", "POST")
      .then(({ data }) => {
        if (useAuth.getState().session !== before)
          throw new Error("Phiên đăng nhập đã thay đổi.");
        setSession(data);
        return data;
      })
      .catch((e) => {
        if (
          (e.status === 401 || e.status === 403) &&
          useAuth.getState().session === before
        )
          setSession(null);
        throw e;
      })
      .finally(() => {
        refreshing = undefined;
      });
  }
  return refreshing;
}
async function request<T>(path: string, method = "GET", body?: unknown) {
  let before = useAuth.getState().session;
  if (before && !before.accessToken) {
    const next = await refresh();
    if (next.user.id !== before.user.id)
      throw new Error("Phiên đăng nhập đã thay đổi.");
    before = next;
  }
  try {
    return await send<T>(path, method, body, before?.accessToken);
  } catch (e) {
    if (
      !(e instanceof ApiError) ||
      e.status !== 401 ||
      (path.startsWith("/auth/") &&
        path !== "/auth/me" &&
        path !== "/auth/change-password") ||
      !before
    )
      throw e;
    const current = useAuth.getState().session;
    if (current?.user.id !== before.user.id) throw e;
    const next =
      current.accessToken === before.accessToken ? await refresh() : current;
    if (next.user.id !== before.user.id) throw e;
    return send<T>(path, method, body, next.accessToken);
  }
}
export const apiClient = {
  list: <T>(path: string) => request<T[]>(path),
  get: <T>(path: string) => request<T>(path).then((r) => r.data),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, "POST", body).then((r) => r.data),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, "PATCH", body).then((r) => r.data),
  delete: <T>(path: string) => request<T>(path, "DELETE").then((r) => r.data),
};
export async function authenticate(register: boolean, body: unknown) {
  const session = await apiClient.post<Session>(
    register ? "/auth/register" : "/auth/login",
    body,
  );
  setSession(session);
}
export async function authenticateWithGoogle(credential: string) {
  const session = await apiClient.post<Session>("/auth/google", { credential });
  setSession(session);
}
export function updateCurrentUser(user: User) {
  const current = useAuth.getState().session;
  if (!current || current.user.id !== user.id) return;
  setSession({ ...current, user });
}
export async function logout() {
  // Let cookie rotation finish before revoking the active refresh token.
  if (refreshing) await refreshing.catch(() => undefined);
  try {
    const token = useAuth.getState().session?.accessToken;
    await send("/auth/logout", "POST", undefined, token);
  } finally {
    setSession(null);
  }
}
