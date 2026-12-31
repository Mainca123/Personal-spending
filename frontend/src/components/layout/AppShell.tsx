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
  CalendarDays,
  House,
  ReceiptText,
  Wallet,
  BookOpen,
  SlidersHorizontal,
  LayoutDashboard,
  ChartNoAxesCombined,
  ChartPie,
  ScanLine,
  Landmark,
  Target,
  Settings,
  ChevronLeft,
  ChevronRight,
  Plus,
  Mail,
  Users,
} from "lucide-react";
import { useDeviceType } from "../../hooks/useDeviceType";
import { useAuth } from "../../lib/api";
import { env } from "../../lib/env";
import { usePeriod } from "../../lib/data";
import { periodLocked } from "../../lib/format";
import { Button } from "../ui";
import { BrandIcon } from "../BrandIcon";
import { AddExpenseFlow } from "../../features/expenses/AddExpenseFlow";
import { ReturnDialog } from "../../features/qr-scanner/ReturnDialog";
import { useGroupTitle } from "../../features/groups/types";

const items = [
  { to: "/", icon: LayoutDashboard, label: "Tổng quan", title: "Tổng quan" },
  {
    to: "/expenses",
    icon: ReceiptText,
    label: "Sổ chi",
    title: "Sổ chi",
  },
  {
    to: "/budgets",
    icon: ChartPie,
    label: "Ngân sách",
    title: "Ngân sách",
  },
  {
    to: "/reports",
    icon: ChartNoAxesCombined,
    label: "Báo cáo",
    title: "Báo cáo chi tiêu",
  },
  {
    to: "/groups",
    icon: Users,
    label: "Nhóm chi tiêu",
    title: "Nhóm chi tiêu",
  },
  {
    to: "/banks",
    icon: Landmark,
    label: "Ngân hàng",
    title: "Ngân hàng đã nối",
  },
  { to: "/goals", icon: Target, label: "Mục tiêu", title: "Mục tiêu" },
  {
    to: "/reflections",
    icon: BookOpen,
    label: "Nhật ký",
    title: "Nhật ký",
  },
  { to: "/settings", icon: Settings, label: "Cài đặt", title: "Cài đặt" },
];

const financeItems = items.slice(0, 5);
const growthItems = items.slice(6, 8);
const settingsItem = items[8];

function NavItem({ item }: { item: (typeof items)[number] }) {
  return (
    <NavLink end to={item.to}>
      <item.icon size={18} />
      <span>{item.label}</span>
    </NavLink>
  );
}

export function DesktopSidebar() {
  return (
    <aside className="sidebar">
      <Link className="brand" to="/">
        <BrandIcon />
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
          <NavItem item={items[5]} />
          <NavItem item={settingsItem} />
        </div>
      </nav>
    </aside>
  );
}

const mobileTabs = [
  { to: "/", label: "Tổng quan", icon: House, matches: ["/"] },
  {
    to: "/spending",
    label: "Chi tiêu",
    icon: Wallet,
    matches: ["/spending", "/expenses", "/budgets", "/reports", "/banks", "/qr", "/groups", "/invite"],
  },
  {
    to: "/plan",
    label: "Kế hoạch",
    icon: Target,
    matches: ["/plan", "/goals", "/reflections"],
  },
];

function MobileHeader() {
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const tab = mobileTabs.find((t) => t.to === pathname);
  const budgetTab = pathname === "/budgets" ? params.get("tab") : null;
  const settingsTab = pathname === "/settings" ? params.get("tab") : null;
  const detail =
    budgetTab === "advice" ||
    budgetTab === "categories" ||
    settingsTab === "mail" ||
    settingsTab === "password" ||
    settingsTab === "profile";
  const back = !tab || detail;
  const isGroupDetail = pathname.startsWith("/groups/");
  const isInvite = pathname.startsWith("/invite/");
  const groupTitle = useGroupTitle((s) => s.title);
  const fallback =
    isGroupDetail || isInvite
      ? "/groups"
      : budgetTab === "advice" ||
          budgetTab === "categories" ||
          pathname === "/expenses" ||
          pathname === "/budgets" ||
          pathname === "/reports" ||
          pathname === "/banks" ||
          pathname === "/groups" ||
          pathname === "/qr"
        ? "/spending"
        : pathname === "/goals" || pathname === "/reflections"
          ? "/plan"
          : settingsTab
            ? "/settings"
            : "/";
  const title =
    budgetTab === "advice"
      ? "Gợi ý chi tiêu"
      : budgetTab === "categories"
        ? "Danh mục chi tiêu"
        : settingsTab === "profile"
          ? "Thông tin cá nhân"
          : settingsTab === "mail"
            ? "Lịch nhắc"
            : settingsTab === "password"
              ? "Đổi mật khẩu"
              : isGroupDetail
                ? groupTitle || "Chi tiết nhóm"
                : isInvite
                  ? "Lời mời nhóm"
                  : pathname === "/reports"
                    ? "Biểu đồ chi tiêu"
                    : pathname === "/qr"
                      ? "Quét VietQR"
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
              : navigate(fallback, { replace: true })
          }
        >
          <ChevronLeft size={22} />
        </button>
      )}
      {pathname === "/" ? (
        <h1 className="pocket-logo">
          <BrandIcon />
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
  const { showScanner } = useDeviceType();
  const { pathname } = useLocation();
  return (
    <div className="pocket-dock">
      {quick && (
        <div className="pocket-actions">
          <Button className="primary" onClick={add}>
            <Plus size={21} />
            Ghi khoản chi
          </Button>
          {showScanner && (
            <Link className="btn" to="/qr">
              <ScanLine size={21} />
              Quét QR
            </Link>
          )}
        </div>
      )}
      <nav className="bottom" aria-label="Điều hướng chính">
        {mobileTabs.map(({ to, label, icon: Icon, matches }) => {
          const active = matches.some((m) =>
            m === "/" ? pathname === "/" : pathname === m || pathname.startsWith(m + "/"),
          );
          return (
            <Link
              key={to}
              to={to}
              className={active ? "active" : undefined}
              aria-current={active ? "page" : undefined}
            >
              <span>
                <Icon size={21} />
              </span>
              {label}
            </Link>
          );
        })}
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
          <CalendarDays size={16} /> Tháng {Number(month.slice(5))}/
          {month.slice(0, 4)}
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
  const archived = periodLocked(usePeriod((s) => s.month));
  const quick =
    !archived &&
    (pathname === "/" || pathname === "/expenses" || pathname === "/spending");
  const hasActions =
    quick || pathname === "/goals" || pathname === "/reflections";
  useEffect(() => {
    if (mobile) window.scrollTo(0, 0);
  }, [mobile, pathname, search]);
  const finance =
    financeItems.some((item) => item.to === pathname) ||
    pathname === "/spending";
  const groupTitle = useGroupTitle((s) => s.title);
  const currentTitle =
    pathname.startsWith("/groups/")
      ? groupTitle || "Chi tiết nhóm"
      : mobileTabs.find((t) => t.to === pathname)?.label ||
        items.find((i) =>
          i.to === "/" ? pathname === "/" : pathname.startsWith(i.to),
        )?.title ||
        env.appName;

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
            </div>
            <div className="actions">
              {finance && (
                <>
                  <Period />
                  {!archived && <Button className="primary" onClick={() => setAdd(true)}>
                    <Plus size={18} /> Ghi khoản chi
                  </Button>}
                </>
              )}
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
      {add && <AddExpenseFlow close={() => setAdd(false)} />}
    </div>
  );
}
