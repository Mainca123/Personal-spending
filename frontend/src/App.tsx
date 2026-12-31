import { lazy, Suspense, useEffect } from "react";
import { useDeviceType } from "./hooks/useDeviceType";
import { Routes, Route, Navigate } from "react-router-dom";
import { refresh, useAuth } from "./lib/api";
import { client } from "./lib/data";
import { Toast } from "./components/ui";
import AppShell from "./components/layout/AppShell";
const AuthPage = lazy(() => import("./features/auth/AuthPage"));
const AdminPage = lazy(() => import("./features/admin/AdminPage"));
const SettingsPage = lazy(() => import("./features/auth/SettingsPage"));
const Dashboard = lazy(() => import("./features/dashboard/DashboardPage"));
const Expenses = lazy(() => import("./features/expenses/ExpensesPage"));
const Banks = lazy(() => import("./features/banks/BanksPage"));
const Budgets = lazy(() => import("./features/budgets/BudgetsPage"));
const Reports = lazy(() => import("./features/dashboard/ReportsPage"));
const Scanner = lazy(() => import("./features/qr-scanner/QrScannerPage"));
const Goals = lazy(() => import("./features/goals/GoalsPage"));
const Reflections = lazy(
  () => import("./features/reflections/ReflectionsPage"),
);
const SpendingHub = lazy(() => import("./features/hubs/SpendingHubPage"));
const PlanHub = lazy(() => import("./features/hubs/PlanHubPage"));
const GroupsPage = lazy(() => import("./features/groups/GroupsPage"));
const GroupDetailPage = lazy(() => import("./features/groups/GroupDetailPage"));
const InvitePage = lazy(() => import("./features/groups/InvitePage"));
function ProtectedRoute() {
  const { mobile, showScanner } = useDeviceType();
  const session = useAuth((s) => s.session);
  useEffect(() => {
    if (session && !session.accessToken) {
      // Protected queries share this refresh and surface transient failures.
      void refresh().catch(() => undefined);
    }
  }, [session]);
  if (!session) return <AuthPage />;
  if (session.user.role === "admin") {
    return (
      <Routes>
        <Route path="/admin" element={<AdminPage key={session.user.id} />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<AppShell key={session.user.id} />}>
        <Route index element={<Dashboard />} />
        <Route path="spending" element={<SpendingHub />} />
        <Route path="plan" element={<PlanHub />} />
        <Route path="expenses" element={<Expenses />} />
        <Route path="groups" element={<GroupsPage />} />
        <Route path="groups/:id" element={<GroupDetailPage />} />
        <Route path="invite/:token" element={<InvitePage />} />
        <Route path="banks" element={<Banks />} />
        <Route path="budgets" element={<Budgets />} />
        <Route
          path="qr"
          element={
            showScanner ? <Scanner /> : <Navigate to="/expenses" replace />
          }
        />
        <Route path="reports" element={<Reports />} />
        <Route path="goals" element={<Goals />} />
        <Route path="reflections" element={<Reflections />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
useAuth.subscribe((next, prev) => {
  if (next.session?.user.id !== prev.session?.user.id) client.clear();
});
export default function App() {
  return (
    <>
      <Suspense fallback={<p role="status">Đang tải…</p>}>
        <ProtectedRoute />
      </Suspense>
      <Toast />
    </>
  );
}
