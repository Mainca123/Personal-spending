import { lazy, Suspense, useEffect, useState } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { logout, refresh, useAuth, ApiError } from "./lib/api";
import { client } from "./lib/data";
import { Button, Card, ErrorText, Toast } from "./components/ui";
import AppShell from "./components/layout/AppShell";
const AuthPage = lazy(() => import("./features/auth/AuthPage"));
const Dashboard = lazy(() => import("./features/dashboard/DashboardPage"));
const Expenses = lazy(() => import("./features/expenses/ExpensesPage"));
const Banks = lazy(() => import("./features/banks/BanksPage"));
const Budgets = lazy(() => import("./features/budgets/BudgetsPage"));
const Scanner = lazy(() => import("./features/qr-scanner/QrScannerPage"));
const Goals = lazy(() => import("./features/goals/GoalsPage"));
const Reflections = lazy(
  () => import("./features/reflections/ReflectionsPage"),
);
function SettingsPage() {
  const session = useAuth((s) => s.session);
  const signOut = useMutation({ mutationFn: logout });
  return (
    <>
      <h1>Cài đặt</h1>
      <Card>
        <h2>{session?.user.fullName}</h2>
        <p>{session?.user.email}</p>
        <ErrorText error={signOut.error} />
        <Button onClick={() => signOut.mutate()} disabled={signOut.isPending}>
          Đăng xuất
        </Button>
      </Card>
    </>
  );
}
function ProtectedRoute() {
  const session = useAuth((s) => s.session),
    [ready, setReady] = useState(false),
    [error, setError] = useState<Error | null>(null),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    refresh()
      .catch((e) => {
        if (active && !(e instanceof ApiError && e.status === 401)) setError(e);
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  if (!ready) return <p className="splash">Đang kiểm tra phiên đăng nhập…</p>;
  return session ? (
    <AppShell key={session.user.id} />
  ) : (
    <Suspense fallback={<p className="splash">Đang tải…</p>}>
      <AuthPage
        sessionError={error}
        retry={() => {
          setError(null);
          setReady(false);
          setAttempt(attempt + 1);
        }}
      />
    </Suspense>
  );
}
useAuth.subscribe((next, prev) => {
  if (next.session?.user.id !== prev.session?.user.id) client.clear();
});
export default function App() {
  return (
    <>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route index element={<Dashboard />} />
          <Route path="expenses" element={<Expenses />} />
          <Route path="banks" element={<Banks />} />
          <Route path="budgets" element={<Budgets />} />
          <Route path="qr" element={<Scanner />} />
          <Route path="goals" element={<Goals />} />
          <Route path="reflections" element={<Reflections />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <Toast />
    </>
  );
}
