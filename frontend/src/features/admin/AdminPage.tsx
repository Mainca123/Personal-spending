import { useState } from "react";
import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import {
  AdaptiveDialog,
  Badge,
  Button,
  Empty,
  ErrorText,
  notify,
} from "../../components/ui";
import { PasswordInput } from "../../components/ui/PasswordInput";
import { apiClient, logout, type Envelope } from "../../lib/api";
import type { User } from "../../lib/types";

interface AdminUser extends User {
  isLocked: boolean;
  createdAt: string;
  pendingReset: boolean;
}

const pageSize = 15;
const usersKey = ["admin", "users"] as const;

function updateUser(client: QueryClient, id: string, changes: Partial<AdminUser>) {
  client.setQueriesData<Envelope<AdminUser[]>>({ queryKey: usersKey }, (page) =>
    page && {
      ...page,
      data: page.data.map((user) => user.id === id ? { ...user, ...changes } : user),
    },
  );
  void client.invalidateQueries({ queryKey: usersKey, refetchType: "active" });
}

export default function AdminPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<AdminUser | null>(null);
  const queryClient = useQueryClient();
  const signOut = useMutation({ mutationFn: logout });
  const users = useQuery({
    queryKey: [...usersKey, search, page],
    queryFn: () => {
      const params = new URLSearchParams({
        search,
        page: String(page),
        limit: String(pageSize),
      });
      return apiClient.list<AdminUser>("/admin/users?" + params);
    },
  });
  const meta = users.data?.meta;
  const pages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;
  const lock = useMutation({
    mutationFn: (user: AdminUser) =>
      apiClient.patch("/admin/users/" + encodeURIComponent(user.id) + "/lock", {
        isLocked: !user.isLocked,
      }),
    onSuccess: (_, user) => {
      updateUser(queryClient, user.id, { isLocked: !user.isLocked });
      notify((user.isLocked ? "Đã mở khóa " : "Đã khóa ") + user.email + ".");
    },
    onError: (error) => notify(error.message),
  });

  return (
    <div className="admin-portal">
      <header className="admin-header">
        <div className="admin-toolbar">
          <h1>Quản trị</h1>
          <form
            role="search"
            className="admin-search"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const term = String(form.get("search") ?? "").trim();
              if (term === search && page === 1) void users.refetch();
              setSearch(term);
              setPage(1);
            }}
          >
            <input
              type="search"
              name="search"
              aria-label="Tìm gần đúng theo email"
              placeholder="Tìm gần đúng theo email..."
            />
            <Button type="submit" className="primary">
              Tìm
            </Button>
          </form>
          <Button
            className="admin-logout logout"
            disabled={signOut.isPending}
            onClick={() => signOut.mutate()}
          >
            <LogOut size={16} aria-hidden="true" /> Đăng xuất
          </Button>
        </div>
      </header>
      <main className="admin-main">
        <ErrorText error={signOut.error} />
        <h2 id="admin-accounts">Danh sách tài khoản</h2>
        <ErrorText error={users.error} />
        {users.isLoading && <p role="status">Đang tải tài khoản…</p>}
        {users.data && (
          <>
            {users.data.data.length ? (
              <table className="admin-table" aria-labelledby="admin-accounts">
                <thead>
                  <tr>
                    <th scope="col">Họ tên</th>
                    <th scope="col">Email</th>
                    <th scope="col">Trạng thái</th>
                    <th scope="col">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {users.data.data.map((user) => (
                    <tr key={user.id}>
                      <th scope="row">{user.fullName}</th>
                      <td className="admin-email">{user.email}</td>
                      <td>
                        <div className="admin-badges">
                          <Badge className={user.isLocked ? "exceeded" : "safe"}>
                            {user.isLocked ? "Đã khóa" : "Đang hoạt động"}
                          </Badge>
                          {user.pendingReset && (
                            <Badge className="warning">Yêu cầu cấp lại MK</Badge>
                          )}
                        </div>
                      </td>
                      <td>
                        {user.role === "admin" ? (
                          <Badge>Quản trị viên</Badge>
                        ) : (
                          <div className="admin-actions">
                            <Button
                              disabled={lock.isPending}
                              onClick={() => {
                                const action = user.isLocked ? "Mở khóa" : "Khóa";
                                if (window.confirm(action + " tài khoản " + user.email + "?")) {
                                  lock.mutate(user);
                                }
                              }}
                            >
                              {user.isLocked ? "Mở khóa" : "Khóa"}
                            </Button>
                            <Button onClick={() => setTarget(user)}>
                              Cấp lại mật khẩu
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>Không tìm thấy tài khoản.</Empty>
            )}
            {meta && (
              <nav className="admin-pagination" aria-label="Phân trang tài khoản">
                <Button disabled={meta.page <= 1} onClick={() => setPage(meta.page - 1)}>
                  Trước
                </Button>
                <span>Trang {meta.page} / {pages} ({meta.total} tài khoản)</span>
                <Button disabled={meta.page >= pages} onClick={() => setPage(meta.page + 1)}>
                  Sau
                </Button>
              </nav>
            )}
          </>
        )}
      </main>
      {target && <ResetPassword target={target} close={() => setTarget(null)} />}
    </div>
  );
}

function randomPassword() {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

function ResetPassword({
  target,
  close,
}: {
  target: AdminUser;
  close: () => void;
}) {
  const [password, setPassword] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: () =>
      apiClient.post(
        "/admin/users/" + encodeURIComponent(target.id) + "/reset-password",
        {
          newPassword: password,
        },
      ),
    onSuccess: () => {
      close();
      updateUser(queryClient, target.id, { pendingReset: false });
      notify("Đã cấp mật khẩu mới cho " + target.email + ".");
    },
  });
  function updatePassword(value: string) {
    setPassword(value);
    setCopyMessage("");
  }
  return (
    <AdaptiveDialog
      title="Đặt lại mật khẩu"
      onClose={() => {
        if (!save.isPending) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <p>{target.email}</p>
        <fieldset disabled={save.isPending}>
          <PasswordInput
            label="Mật khẩu mới"
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => updatePassword(e.target.value)}
          />
          <div className="chips">
            <Button onClick={() => updatePassword(randomPassword())}>
              Tạo ngẫu nhiên
            </Button>
            <Button
              disabled={!password}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(password);
                  setCopyMessage("Đã sao chép mật khẩu.");
                } catch {
                  setCopyMessage(
                    "Hãy hiện mật khẩu và chọn nội dung để sao chép.",
                  );
                }
              }}
            >
              Sao chép
            </Button>
          </div>
          {copyMessage && <small role="status">{copyMessage}</small>}
          <ErrorText error={save.error} />
          <Button className="primary" type="submit">
            Cấp mật khẩu mới
          </Button>
        </fieldset>
      </form>
    </AdaptiveDialog>
  );
}
