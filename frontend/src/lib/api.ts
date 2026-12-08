import { create } from "zustand";
import { env } from "./env";
import type { User } from "./types";
interface Session {
  accessToken: string;
  user: User;
}
interface Envelope<T> {
  data: T;
  meta?: { page: number; limit: number; total: number };
}
export const useAuth = create<{ session: Session | null }>(() => ({
  session: null,
}));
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
  if (!refreshing)
    refreshing = send<Session>("/auth/refresh", "POST")
      .then(({ data }) => {
        useAuth.setState({ session: data });
        return data;
      })
      .catch((e) => {
        if (e.status === 401 || e.status === 403)
          useAuth.setState({ session: null });
        throw e;
      })
      .finally(() => {
        refreshing = undefined;
      });
  return refreshing;
}
async function request<T>(path: string, method = "GET", body?: unknown) {
  const before = useAuth.getState().session;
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
  useAuth.setState({ session });
}
export async function logout() {
  // Let cookie rotation finish before revoking the active refresh token.
  if (refreshing) await refreshing.catch(() => undefined);
  await apiClient.post("/auth/logout");
  useAuth.setState({ session: null });
}
