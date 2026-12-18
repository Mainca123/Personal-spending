import { useState, Suspense } from "react";
import { NavLink, Outlet, Link, useLocation } from "react-router-dom";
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
  ChevronLeft,
  ChevronRight,
  Plus,
  Flame,
  Mail,
} from "lucide-react";
import { useDeviceType } from "../../hooks/useDeviceType";
import { useAuth } from "../../lib/api";
import { env } from "../../lib/env";
import { useTodayReflection, usePeriod } from "../../lib/data";
import { Button } from "../ui";
import { ExpenseForm } from "../../features/expenses/ExpenseForm";
import { ReturnDialog } from "../../features/qr-scanner/ReturnDialog";

const items = [
  { to: "/", icon: LayoutDashboard, label: "Tổng quan", title: "Tổng quan" },
  { to: "/expenses", icon: List, label: "Chi tiêu", title: "Chi tiêu & giao dịch" },
  { to: "/budgets", icon: ChartPie, label: "Ngân sách", title: "Ngân sách & danh mục" },
  { to: "/qr", icon: ScanLine, label: "Quét QR", title: "Quét VietQR" },
  { to: "/banks", icon: Landmark, label: "Ngân hàng", title: "Ngân hàng đã nối" },
  { to: "/goals", icon: Target, label: "Mục tiêu", title: "Mục tiêu" },
  { to: "/reflections", icon: Heart, label: "Việc tốt", title: "Việc tốt mỗi ngày" },
  { to: "/settings", icon: Settings, label: "Cài đặt", title: "Cài đặt" },
];

const financeItems = items.slice(0, 5);
const growthItems = items.slice(5, 7);
const settingsItem = items[7];

function NavItem({ item }: { item: (typeof items)[number] }) {
  return (
    <NavLink
      end
      to={item.to}
      className={({ isActive }) =>
        (isActive ? "active " : "") + (item.to === "/qr" ? "scan" : "")
      }
    >
      <item.icon size={18} />
      <span>{item.label}</span>
    </NavLink>
  );
}

export function DesktopSidebar() {
  return (
    <aside className="sidebar">
      <Link className="brand" to="/">
        <span className="sidebar-mark">
          <WalletCards size={18} />
        </span>
        <span>{env.appName}</span>
      </Link>
      <nav className="sidebar-nav">
        <div className="sidebar-group">
          <span className="sidebar-section">Tài chính</span>
          {financeItems.map((item) => (
            <NavItem key={item.to} item={item} />
          ))}
        </div>
        <div className="sidebar-group">
          <span className="sidebar-section">Phát triển</span>
          {growthItems.map((item) => (
            <NavItem key={item.to} item={item} />
          ))}
        </div>
        <div className="sidebar-bottom">
          <NavItem item={settingsItem} />
        </div>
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
      <div className="month-field">
        <span aria-hidden="true">{month.slice(5)}/{month.slice(0, 4)}</span>
        <input
          aria-label="Chọn tháng"
          type="month"
          value={month}
          onChange={(e) => {
            if (/^\d{4}-\d{2}$/.test(e.target.value))
              usePeriod.setState({ month: e.target.value });
          }}
        />
      </div>
      <Button aria-label="Tháng sau" onClick={() => step(1)}>
        <ChevronRight size={17} />
      </Button>
    </div>
  );
}

export default function AppShell() {
  const { mobile, desktop } = useDeviceType(),
    [add, setAdd] = useState(false),
    user = useAuth((s) => s.session!.user),
    { pathname } = useLocation();
  const reflection = useTodayReflection();
  const currentTitle =
    items.find((i) => (i.to === "/" ? pathname === "/" : pathname.startsWith(i.to)))
      ?.title || env.appName;

  return (
    <div className={mobile ? "mobile" : desktop ? "desktop" : "tablet"}>
      {mobile ? <MobileBottomNav /> : <DesktopSidebar />}
      <div className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            {!mobile && <h1 className="topbar-title">{currentTitle}</h1>}
            <Period />
          </div>
          <div className="actions">
            {!mobile && (
              <>
                <span className="streak">
                  <Flame size={16} />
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
        <footer className="app-footer">
          <span>
            © {new Date().getFullYear()} {env.appName} · MainCa Studio
          </span>
          <a href="mailto:chinh.gs2005@gmail.com">
            <Mail size={14} /> Hỗ trợ: chinh.gs2005@gmail.com
          </a>
        </footer>
      </div>
      {add && <ExpenseForm close={() => setAdd(false)} />}
    </div>
  );
}
