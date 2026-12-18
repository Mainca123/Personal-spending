import { Link, useSearchParams } from "react-router-dom";
import {
  BellRing,
  ChevronRight,
  KeyRound,
  Landmark,
  LogOut,
  Tags,
} from "lucide-react";
import { useDeviceType } from "../../hooks/useDeviceType";
import { useMutation } from "@tanstack/react-query";
import { apiClient, logout, useAuth } from "../../lib/api";
import { Button, Card, ErrorText, notify } from "../../components/ui";
import { PasswordInput } from "../../components/ui/PasswordInput";
import { ReminderSettings } from "./ReminderSettings";

export default function SettingsPage() {
  const user = useAuth((s) => s.session!.user);
  const signOut = useMutation({ mutationFn: logout });
  const [params] = useSearchParams();
  const tab = params.get("tab");
  const { mobile } = useDeviceType();
  if (mobile && tab === "mail") return <ReminderSettings />;
  if (mobile && tab === "password")
    return (
      <Card className="password-settings">
        <h2>Đổi mật khẩu</h2>
        <ChangePassword />
      </Card>
    );
  return (
    <>
      <h1>Cài đặt</h1>
      {mobile && (
        <>
          <section className="pocket-group">
            <h2>Chi tiêu</h2>
            <div className="pocket-list">
              <Link className="pocket-row" to="/banks">
                <span className="pocket-symbol" data-tone="car">
                  <Landmark size={20} />
                </span>
                <span className="pocket-copy">
                  <strong>Ngân hàng</strong>
                  <small>Nối tài khoản và cấu hình VietQR</small>
                </span>
                <ChevronRight size={17} />
              </Link>
              <Link className="pocket-row" to="/budgets?tab=categories">
                <span className="pocket-symbol" data-tone="utensils">
                  <Tags size={20} />
                </span>
                <span className="pocket-copy">
                  <strong>Danh mục chi</strong>
                  <small>Thêm, sửa và chọn biểu tượng</small>
                </span>
                <ChevronRight size={17} />
              </Link>
            </div>
          </section>
          <section className="pocket-group">
            <h2>Nhắc nhở và tài khoản</h2>
            <div className="pocket-list">
              <Link className="pocket-row" to="/settings?tab=mail">
                <span className="pocket-symbol" data-tone="book">
                  <BellRing size={20} />
                </span>
                <span className="pocket-copy">
                  <strong>Nhắc việc qua email</strong>
                  <small>Giờ gửi và tần suất góp ý AI</small>
                </span>
                <ChevronRight size={17} />
              </Link>
              <Link className="pocket-row" to="/settings?tab=password">
                <span className="pocket-symbol">
                  <KeyRound size={20} />
                </span>
                <strong>Đổi mật khẩu</strong>
                <ChevronRight size={17} />
              </Link>
            </div>
          </section>
        </>
      )}
      <Card className="account-settings">
        <h2>{user.fullName}</h2>
        <p>{user.email}</p>
        <ErrorText error={signOut.error} />
        <div className="chips">
          <Button
            className="logout"
            onClick={() => signOut.mutate()}
            disabled={signOut.isPending}
          >
            <LogOut size={16} aria-hidden="true" /> Đăng xuất
          </Button>
          {user.role === "admin" && <Link to="/admin">Quản trị (Admin)</Link>}
        </div>
      </Card>
      {!mobile && (
        <div className="desk-settings">
          <ReminderSettings />
          <Card className="password-settings">
            <h2>Đổi mật khẩu</h2>
            {user.role === "admin" ? (
              <p>Tài khoản quản trị mặc định không thể tự thay đổi mật khẩu.</p>
            ) : (
              <ChangePassword />
            )}
          </Card>
        </div>
      )}
    </>
  );
}

function ChangePassword() {
  const change = useMutation({
    mutationFn: async (data: FormData) => {
      const values = Object.fromEntries(data);
      if (values.newPassword !== values.confirmPassword)
        throw new Error("Mật khẩu xác nhận chưa khớp.");
      await apiClient.post("/auth/change-password", values);
    },
    onSuccess: () => notify("Đã đổi mật khẩu."),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        change.mutate(new FormData(form), { onSuccess: () => form.reset() });
      }}
    >
      <fieldset disabled={change.isPending}>
        <PasswordInput
          name="currentPassword"
          label="Mật khẩu hiện tại"
          autoComplete="current-password"
        />
        <PasswordInput
          name="newPassword"
          label="Mật khẩu mới"
          minLength={8}
          autoComplete="new-password"
        />
        <PasswordInput
          name="confirmPassword"
          label="Xác nhận mật khẩu mới"
          minLength={8}
          autoComplete="new-password"
        />
        <ErrorText error={change.error} />
        <Button type="submit" className="primary">
          Lưu mật khẩu mới
        </Button>
      </fieldset>
    </form>
  );
}
