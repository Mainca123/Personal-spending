import { useState, Suspense } from "react";
import { NavLink, Outlet, Link } from "react-router-dom";
import {
  WalletCards,
  LayoutDashboard,
  List,
  ChartPie,
  ScanLine,
  Landmark,
  Target,
  Heart,
  Settings,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Plus,
  Flame,
} from "lucide-react";
import { useDeviceType } from "../../hooks/useDeviceType";
import { useAuth } from "../../lib/api";
import { env } from "../../lib/env";
import { useTodayReflection, usePeriod } from "../../lib/data";
import { Button } from "../ui";
import { ExpenseForm } from "../../features/expenses/ExpenseForm";
import { ReturnDialog } from "../../features/qr-scanner/ReturnDialog";
const items = [
  { to: "/", icon: LayoutDashboard, label: "Tổng quan" },
  { to: "/expenses", icon: List, label: "Chi tiêu" },
  { to: "/budgets", icon: ChartPie, label: "Ngân sách & danh mục" },
  { to: "/qr", icon: ScanLine, label: "Quét QR" },
  { to: "/banks", icon: Landmark, label: "Ngân hàng đã nối" },
  { to: "/goals", icon: Target, label: "Mục tiêu" },
  { to: "/reflections", icon: Heart, label: "Việc tốt" },
  { to: "/settings", icon: Settings, label: "Cài đặt" },
];
function NavItem({ item }: { item: (typeof items)[number] }) {
  return (
    <NavLink
      end
      to={item.to}
      className={({ isActive }) =>
        (isActive ? "active " : "") + (item.to === "/qr" ? "scan" : "")
      }
    >
      <item.icon size={20} />
      <span>{item.label}</span>
    </NavLink>
  );
}
export function DesktopSidebar() {
  const admin = useAuth((s) => s.session?.user.role === "admin");
  return (
    <aside className="sidebar">
      <Link className="brand" to="/">
        <WalletCards />
        {env.appName}
      </Link>
      <nav>
        {items.map((item) => (
          <NavItem key={item.to} item={item} />
        ))}
        {admin && (
          <NavItem
            item={{
              to: "/admin",
              icon: ShieldCheck,
              label: "Quản trị (Admin)",
            }}
          />
        )}
      </nav>
    </aside>
  );
}
export function MobileBottomNav() {
  return (
    <nav className="bottom">
      {[0, 1, 3, 5, 6].map((i) => (
        <NavItem item={items[i]} key={i} />
      ))}
    </nav>
  );
}
function Period() {
  const month = usePeriod((s) => s.month);
  function step(n: number) {
    const d = new Date(month + "-01T12:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + n);
    usePeriod.setState({ month: d.toISOString().slice(0, 7) });
  }
  return (
    <div className="period">
      <Button aria-label="Tháng trước" onClick={() => step(-1)}>
        <ChevronLeft size={17} />
      </Button>
      <input
        aria-label="Chọn tháng"
        type="month"
        value={month}
        onChange={(e) => {
          if (/^\d{4}-\d{2}$/.test(e.target.value))
            usePeriod.setState({ month: e.target.value });
        }}
      />
      <Button aria-label="Tháng sau" onClick={() => step(1)}>
        <ChevronRight size={17} />
      </Button>
    </div>
  );
}
export default function AppShell() {
  const { mobile, desktop } = useDeviceType(),
    [add, setAdd] = useState(false),
    user = useAuth((s) => s.session!.user);
  const reflection = useTodayReflection();
  return (
    <div className={mobile ? "mobile" : desktop ? "desktop" : "tablet"}>
      {mobile ? <MobileBottomNav /> : <DesktopSidebar />}
      <div className="workspace">
        <header className="topbar">
          <Period />
          <div className="actions">
            {!mobile && (
              <>
                <span className="streak">
                  <Flame size={17} />
                  {reflection.data
                    ? reflection.data.stats.currentStreak +
                      " ngày · " +
                      reflection.data.stats.totalPoints +
                      " điểm"
                    : "—"}
                </span>
                <Link className="btn" to="/qr">
                  <ScanLine size={16} /> Quét QR
                </Link>
              </>
            )}
            <Button
              className="primary"
              aria-label="Ghi chi tiêu"
              onClick={() => setAdd(true)}
            >
              <Plus size={18} />
              {!mobile && "Ghi chi tiêu"}
            </Button>
            <Link
              className="avatar"
              aria-label="Cài đặt tài khoản"
              to="/settings"
            >
              {user.fullName.trim().slice(0, 1).toUpperCase()}
            </Link>
          </div>
        </header>
        <main className="content">
          <ReturnDialog user={user.id} />
          <Suspense fallback={<p>Đang tải…</p>}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      {add && <ExpenseForm close={() => setAdd(false)} />}
    </div>
  );
}
