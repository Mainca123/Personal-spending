import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BellRing, ChevronRight, Copy, KeyRound, LogOut } from "lucide-react";
import { Avatar } from "../../components/Avatar";
import { useDeviceType } from "../../hooks/useDeviceType";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  apiClient,
  logout,
  updateCurrentUser,
  useAuth,
} from "../../lib/api";
import { client } from "../../lib/data";
import { env } from "../../lib/env";
import type { User } from "../../lib/types";
import {
  AdaptiveDialog,
  Button,
  Card,
  ErrorText,
  notify,
} from "../../components/ui";
import { PasswordInput } from "../../components/ui/PasswordInput";
import { ReminderSettings } from "./ReminderSettings";

const nameCooldownMs = 30 * 86400_000;
function nameCooldown(nameChangedAt?: string | null) {
  if (!nameChangedAt) return null;
  const nextAt = new Date(nameChangedAt).getTime() + nameCooldownMs;
  const remaining = nextAt - Date.now();
  if (remaining <= 0) return null;
  return {
    daysLeft: Math.ceil(remaining / 86400_000),
    nextDate: new Intl.DateTimeFormat("vi-VN", {
      timeZone: env.timezone,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(nextAt)),
  };
}

export default function SettingsPage() {
  const user = useAuth((s) => s.session!.user);
  const signOut = useMutation({ mutationFn: logout });
  const [params] = useSearchParams();
  const tab = params.get("tab");
  const { mobile } = useDeviceType();

  if (mobile && tab === "profile") return <ProfileScreen user={user} />;
  if (mobile && tab === "mail") return <ReminderSettings />;
  if (mobile && tab === "password")
    return (
      <Card className="password-settings">
        <h2>Đổi mật khẩu</h2>
        <ChangePassword />
      </Card>
    );

  return (
    <div className={mobile ? "hub-page" : "grid gap-5"}>
      <h1>Cài đặt</h1>
      {mobile ? (
        <>
          <section className="pocket-group">
            <h2 className="hub-label">Thông tin cá nhân</h2>
            <div className="pocket-list hub-list">
              <Link className="pocket-row" to="/settings?tab=profile">
                <Avatar name={user.fullName} url={user.avatarUrl} size={40} />
                <span className="pocket-copy">
                  <strong>{user.fullName}</strong>
                  <small>{user.email}</small>
                </span>
                <ChevronRight size={17} />
              </Link>
            </div>
          </section>
          <section className="pocket-group">
            <h2 className="hub-label">Nhắc nhở &amp; bảo mật</h2>
            <div className="pocket-list hub-list">
              <Link className="pocket-row" to="/settings?tab=mail">
                <span className="pocket-symbol" data-tone="book">
                  <BellRing size={19} />
                </span>
                <span className="pocket-copy">
                  <strong>Nhắc việc qua email</strong>
                  <small>Giờ gửi và tần suất góp ý AI</small>
                </span>
                <ChevronRight size={17} />
              </Link>
              <Link className="pocket-row" to="/settings?tab=password">
                <span className="pocket-symbol">
                  <KeyRound size={19} />
                </span>
                <span className="pocket-copy">
                  <strong>Đổi mật khẩu</strong>
                  <small>Cập nhật mật khẩu đăng nhập</small>
                </span>
                <ChevronRight size={17} />
              </Link>
            </div>
          </section>
          {user.role === "admin" && (
            <Link className="btn" to="/admin">
              Quản trị (Admin)
            </Link>
          )}
          <div className="settings-logout-wrap">
            <ErrorText error={signOut.error} />
            <Button
              className="logout settings-logout-btn"
              onClick={() => signOut.mutate()}
              disabled={signOut.isPending}
            >
              <LogOut size={17} aria-hidden="true" /> Đăng xuất
            </Button>
          </div>
        </>
      ) : (
        <>
          <ProfileScreen user={user} desktop />
          <div className="desk-settings">
            <ReminderSettings />
            <Card className="password-settings">
              <h2>Đổi mật khẩu</h2>
              {user.role === "admin" ? (
                <p>
                  Tài khoản quản trị mặc định không thể tự thay đổi mật khẩu.
                </p>
              ) : (
                <ChangePassword />
              )}
            </Card>
          </div>
          <Card className="desk-logout-card">
            <ErrorText error={signOut.error} />
            <div className="chips">
              {user.role === "admin" && (
                <Link to="/admin">Quản trị (Admin)</Link>
              )}
              <Button
                className="logout"
                onClick={() => signOut.mutate()}
                disabled={signOut.isPending}
              >
                <LogOut size={16} aria-hidden="true" /> Đăng xuất
              </Button>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function ProfileScreen({ user, desktop = false }: { user: User; desktop?: boolean }) {
  const profile = useQuery({
    queryKey: ["auth", "me", user.id],
    queryFn: () => apiClient.get<User>("/auth/me"),
  });
  const current = profile.data ?? user;
  const cooldown = profile.data
    ? nameCooldown(profile.data.nameChangedAt)
    : null;
  const [draft, setDraft] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const name = draft ?? current.fullName;
  const trimmed = name.trim();
  const changed = trimmed.length > 0 && trimmed !== current.fullName;
  const canEdit = Boolean(profile.data) && !cooldown;

  const save = useMutation({
    mutationFn: () =>
      apiClient.patch<User>("/auth/me", { fullName: trimmed }),
    onSuccess: (updated) => {
      updateCurrentUser(updated);
      client.setQueryData(["auth", "me", user.id], updated);
      setDraft(null);
      setConfirming(false);
      notify("Đã cập nhật tên hiển thị.");
    },
  });

  return (
    <>
      <Card className={desktop ? "profile-card desk-profile" : "profile-card"}>
        <div className="profile-header">
          <Avatar
            name={current.fullName}
            url={current.avatarUrl}
            size={desktop ? 56 : 68}
          />
          <div className="profile-meta">
            <strong>{current.fullName}</strong>
            <small>{current.email}</small>
            {current.handle && (
              <button
                type="button"
                className="handle-row"
                onClick={() => {
                  void navigator.clipboard?.writeText("@" + current.handle);
                  notify("Đã sao chép @" + current.handle);
                }}
              >
                @{current.handle} <Copy size={12} />
              </button>
            )}
          </div>
        </div>
        <div className="profile-fields">
          <ErrorText error={profile.error} />
          {profile.isLoading ? (
            <small>Đang tải thông tin…</small>
          ) : canEdit ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!changed || save.isPending) return;
                setConfirming(true);
              }}
            >
              <label>
                Tên hiển thị
                <input
                  name="fullName"
                  value={name}
                  onChange={(e) => {
                    save.reset();
                    setDraft(e.target.value);
                  }}
                  maxLength={120}
                  required
                />
              </label>
              <label>
                Email
                <input type="email" value={current.email} disabled readOnly />
              </label>
              <ErrorText error={save.error} />
              {changed && (
                <Button
                  type="submit"
                  className="primary"
                  disabled={save.isPending}
                >
                  Lưu thay đổi
                </Button>
              )}
            </form>
          ) : (
            <div className="profile-readonly">
              <div className="profile-field">
                <small>Tên hiển thị</small>
                <strong>{current.fullName}</strong>
                {cooldown && (
                  <small className="muted">
                    Bạn có thể đổi lại sau {cooldown.daysLeft} ngày (
                    {cooldown.nextDate}).
                  </small>
                )}
              </div>
              <div className="profile-field">
                <small>Email</small>
                <strong>{current.email}</strong>
              </div>
            </div>
          )}
        </div>
      </Card>
      {confirming && (
        <AdaptiveDialog
          title="Xác nhận đổi tên"
          onClose={() => {
            if (!save.isPending) setConfirming(false);
          }}
        >
          <p>
            Bạn có chắc muốn đổi tên hiển thị thành{" "}
            <strong>“{trimmed}”</strong>? Sau khi lưu, bạn sẽ phải chờ{" "}
            <strong>30 ngày</strong> nữa mới có thể đổi lại.
          </p>
          <ErrorText error={save.error} />
          <div className="chips">
            <Button
              type="button"
              disabled={save.isPending}
              onClick={() => setConfirming(false)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              className="primary"
              disabled={save.isPending}
              onClick={() => save.mutate()}
            >
              {save.isPending ? "Đang lưu…" : "Xác nhận lưu"}
            </Button>
          </div>
        </AdaptiveDialog>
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
