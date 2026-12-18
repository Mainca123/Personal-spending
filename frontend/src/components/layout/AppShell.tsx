import { useState, Suspense, useEffect } from "react";
import {
  NavLink,
  Outlet,
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import {
  WalletCards,
  House,
  ReceiptText,
  Wallet,
  BookOpen,
  SlidersHorizontal,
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
  {
    to: "/expenses",
    icon: List,
    label: "Chi tiêu",
    title: "Chi tiêu & giao dịch",
  },
  {
    to: "/budgets",
    icon: ChartPie,
    label: "Ngân sách",
    title: "Ngân sách & danh mục",
  },
  { to: "/qr", icon: ScanLine, label: "Quét QR", title: "Quét VietQR" },
  {
    to: "/banks",
    icon: Landmark,
    label: "Ngân hàng",
    title: "Ngân hàng đã nối",
  },
  { to: "/goals", icon: Target, label: "Mục tiêu", title: "Mục tiêu" },
  {
    to: "/reflections",
    icon: Heart,
    label: "Việc tốt",
    title: "Việc tốt mỗi ngày",
  },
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

const mobileTabs = [
  { to: "/", label: "Tổng quan", icon: House },
  { to: "/expenses", label: "Sổ chi", icon: ReceiptText },
  { to: "/budgets", label: "Ngân sách", icon: Wallet },
  { to: "/goals", label: "Mục tiêu", icon: Target },
  { to: "/reflections", label: "Nhật ký", icon: BookOpen },
];

function MobileHeader() {
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const tab = mobileTabs.find((t) => t.to === pathname);
  const detail = pathname === "/budgets" && params.get("tab") === "advice";
  const back = !tab || detail;
  const title = detail
    ? "Gợi ý chi tiêu"
    : pathname === "/settings" && params.get("tab") === "mail"
      ? "Lịch nhắc"
      : tab?.label || items.find((i) => i.to === pathname)?.title;
  return (
    <header className="pocket-header">
      {back && (
        <button
          type="button"
          className="pocket-back"
          aria-label="Quay lại"
          onClick={() =>
            key !== "default"
              ? navigate(-1)
              : navigate(
                  detail
                    ? "/budgets"
                    : pathname === "/banks" ||
                        (pathname === "/settings" && params.has("tab"))
                      ? "/settings"
                      : "/",
                  { replace: true },
                )
          }
        >
          <ChevronLeft size={22} />
        </button>
      )}
      {pathname === "/" ? (
        <h1 className="pocket-logo">
          <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
            <rect width="32" height="32" rx="11" fill="#10483e" />
            <path d="M8 10Q20 11 25 5Q25 24 11 23Q6 21 8 10" fill="#d1fb98" />
            <path
              d="M7 26 19 14"
              stroke="#10483e"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
          Gọn
        </h1>
      ) : (
        <h1>{title}</h1>
      )}
      {!back && (
        <Link to="/settings">
          <SlidersHorizontal size={18} />
          Cài đặt
        </Link>
      )}
    </header>
  );
}

function MobileBottomNav({ add, quick }: { add: () => void; quick: boolean }) {
  return (
    <div className="pocket-dock">
      {quick && (
        <div className="pocket-actions">
          <Button className="primary" onClick={add}>
            <Plus size={21} />
            Ghi khoản chi
          </Button>
          <Link className="btn" to="/qr">
            <ScanLine size={21} />
            Quét QR
          </Link>
        </div>
      )}
      <nav className="bottom" aria-label="Điều hướng chính">
        {mobileTabs.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end>
            <span>
              <Icon size={21} />
            </span>
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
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
        <span aria-hidden="true">
          {month.slice(5)}/{month.slice(0, 4)}
        </span>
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
    { pathname, search } = useLocation();
  const quick = pathname === "/" || pathname === "/expenses";
  const hasActions =
    quick || pathname === "/goals" || pathname === "/reflections";
  useEffect(() => {
    if (mobile) window.scrollTo(0, 0);
  }, [mobile, pathname, search]);
  const reflection = useTodayReflection();
  const currentTitle =
    items.find((i) =>
      i.to === "/" ? pathname === "/" : pathname.startsWith(i.to),
    )?.title || env.appName;

  return (
    <div className={mobile ? "mobile" : desktop ? "desktop" : "tablet"}>
      {!mobile && <DesktopSidebar />}
      <div className="workspace">
        {mobile ? (
          <MobileHeader />
        ) : (
          <header className="topbar">
            <div className="topbar-left">
              <h1 className="topbar-title">{currentTitle}</h1>
              <Period />
            </div>
            <div className="actions">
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

              <Button
                className="primary"
                aria-label="Ghi chi tiêu"
                onClick={() => setAdd(true)}
              >
                <Plus size={18} />
                Ghi chi tiêu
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
        )}
        <main
          className={mobile && hasActions ? "content with-actions" : "content"}
        >
          <ReturnDialog user={user.id} />
          <Suspense fallback={<p>Đang tải…</p>}>
            <Outlet />
          </Suspense>
        </main>
        {(!mobile || pathname === "/settings") && (
          <footer className="app-footer">
            <span>
              © {new Date().getFullYear()} {env.appName} · MainCa Studio
            </span>
            <a href="mailto:chinh.gs2005@gmail.com">
              <Mail size={14} /> Hỗ trợ: chinh.gs2005@gmail.com
            </a>
          </footer>
        )}
      </div>
      {mobile && <MobileBottomNav add={() => setAdd(true)} quick={quick} />}
      {add && <ExpenseForm close={() => setAdd(false)} />}
    </div>
  );
}
