import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { apiClient, logout, useAuth } from "../../lib/api";
import { Button, Card, ErrorText, notify } from "../../components/ui";
import { PasswordInput } from "../../components/ui/PasswordInput";
import { ReminderSettings } from "./ReminderSettings";

export default function SettingsPage() {
  const user = useAuth((s) => s.session!.user);
  const signOut = useMutation({ mutationFn: logout });
  return (
    <>
      <h1>Cài đặt</h1>
      <Card>
        <h2>{user.fullName}</h2>
        <p>{user.email}</p>
        <ErrorText error={signOut.error} />
        <div className="chips">
          <Button onClick={() => signOut.mutate()} disabled={signOut.isPending}>
            Đăng xuất
          </Button>
          {user.role === "admin" && <Link to="/admin">Quản trị (Admin)</Link>}
        </div>
      </Card>
      <ReminderSettings />
      <Card className="password-settings">
        <h2>Đổi mật khẩu</h2>
        {user.role === "admin" ? (
          <p>Tài khoản quản trị mặc định không thể tự thay đổi mật khẩu.</p>
        ) : (
          <ChangePassword />
        )}
      </Card>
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
