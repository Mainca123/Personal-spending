import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { env } from "./env";

const hintKey = "gon_user_hint";
const user = { id: "1", email: "user@example.com", fullName: "Test User", role: "user" };
const session = { accessToken: "in-memory-token", user: { ...user, extra: "private" } };
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.resetModules();
  const entries = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  });
  vi.stubGlobal("fetch", fetchMock.mockReset());
});
afterEach(() => vi.unstubAllGlobals());

function ok(data: unknown) {
  return Response.json({ success: true, data });
}

it.each([null, "{", '{"role":"admin"}'])("starts signed out for hint %j", async (raw) => {
  if (raw !== null) localStorage.setItem(hintKey, raw);
  const { useAuth } = await import("./api");
  expect(useAuth.getState().session).toBeNull();
});

it.each(["login", "register", "google"])("saves only the user hint after %s", async (method) => {
  const { authenticate, authenticateWithGoogle, useAuth } = await import("./api");
  fetchMock.mockResolvedValueOnce(ok(session));
  const body = method === "google"
    ? { credential: "google-credential" }
    : { email: user.email, password: "password" };
  if (method === "google") await authenticateWithGoogle("google-credential");
  else await authenticate(method === "register", body);
  expect(fetchMock).toHaveBeenCalledWith(
    `${env.apiBase}/auth/${method}`,
    expect.objectContaining({ method: "POST", body: JSON.stringify(body) }),
  );
  expect(useAuth.getState().session).toEqual(session);
  expect(JSON.parse(localStorage.getItem(hintKey)!)).toEqual(user);
});

it("holds concurrent queries until one refresh supplies their bearer token", async () => {
  const hint = { ...user, fullName: "Old name" };
  localStorage.setItem(hintKey, JSON.stringify(hint));
  const { apiClient, refresh, useAuth } = await import("./api");
  expect(useAuth.getState().session).toEqual({ accessToken: "", user: hint });
  let finish!: (response: Response) => void;
  fetchMock.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  fetchMock.mockImplementation(async () => ok([]));
  const pending = Promise.all([refresh(), apiClient.get("/expenses"), apiClient.get("/goals")]);
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([env.apiBase + "/auth/refresh"]);
  finish(ok(session));
  await pending;
  expect(fetchMock.mock.calls.slice(1).map(([url, init]) => [
    url, new Headers(init?.headers).get("Authorization"),
  ])).toEqual([
    [env.apiBase + "/expenses", "Bearer in-memory-token"],
    [env.apiBase + "/goals", "Bearer in-memory-token"],
  ]);
  expect(JSON.parse(localStorage.getItem(hintKey)!)).toEqual(user);
});

it.each([401, 403])("clears an expired hint on %i without sending the queued request", async (status) => {
  localStorage.setItem(hintKey, JSON.stringify(user));
  const { apiClient, useAuth } = await import("./api");
  fetchMock.mockResolvedValueOnce(new Response(null, { status }));
  await expect(apiClient.get("/goals")).rejects.toMatchObject({ status });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem(hintKey)).toBeNull();
  expect(useAuth.getState().session).toBeNull();
});

it("removes the hint even when the logout request fails", async () => {
  localStorage.setItem(hintKey, JSON.stringify(user));
  const { logout, useAuth } = await import("./api");
  fetchMock.mockRejectedValueOnce(new Error("offline"));
  await expect(logout()).rejects.toThrow();
  expect(localStorage.getItem(hintKey)).toBeNull();
  expect(useAuth.getState().session).toBeNull();
});
