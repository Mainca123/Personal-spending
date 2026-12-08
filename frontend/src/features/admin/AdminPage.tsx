import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  AdaptiveDialog,
  Badge,
  Button,
  Card,
  Empty,
  ErrorText,
  notify,
} from "../../components/ui";
import { PasswordInput } from "../../components/ui/PasswordInput";
import { apiClient, useAuth } from "../../lib/api";
import { refreshResources, useData } from "../../lib/data";
import { dateTime } from "../../lib/format";
import type { User } from "../../lib/types";

interface ResetRequest {
  id: string;
  userId: string | null;
  email: string;
  note?: string;
  status?: string;
  createdAt: string;
}

interface ResetTarget {
  userId: string;
  email: string;
  requestId?: string;
}

export default function AdminPage() {
  const adminId = useAuth((s) => s.session!.user.id);
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState<ResetTarget | null>(null);
  const requests = useData<ResetRequest[]>("/admin/reset-requests");
  const users = useData<User[]>(
    "/admin/users?search=" + encodeURIComponent(search),
  );
  const pending = requests.data?.filter(
    (r) => !r.status || r.status === "pending",
  );
  const openRequest = useMutation({
    mutationFn: async (request: ResetRequest): Promise<ResetTarget> => {
      let userId = request.userId;
      if (!userId) {
        const matches = await apiClient.get<User[]>(
          "/admin/users?search=" + encodeURIComponent(request.email),
        );
        const user = matches.find(
          (u) => u.email.toLowerCase() === request.email.toLowerCase(),
        );
        if (!user)
          throw new Error(
            "Không tìm thấy tài khoản cho " + request.email + ".",
          );
        if (user.role === "admin")
          throw new Error("Không thể đặt lại mật khẩu quản trị viên.");
        userId = user.id;
      }
      return { userId, email: request.email, requestId: request.id };
    },
    onSuccess: setTarget,
  });
  return (
    <>
      <h1>Quản trị</h1>
      <Card className="admin-section">
        <h2>Yêu cầu quên mật khẩu đang chờ</h2>
        <ErrorText error={requests.error || openRequest.error} />
        {requests.isLoading && <p>Đang tải yêu cầu…</p>}
        {pending?.length === 0 && <Empty>Không có yêu cầu đang chờ.</Empty>}
        {pending?.map((r) => {
          const user = users.data?.find((u) => u.id === r.userId);
          return (
            <article className="admin-row" key={r.id}>
              <div>
                <strong>{r.email}</strong>
                {r.createdAt && <small>{dateTime(r.createdAt)}</small>}
                {r.note && <p>{r.note}</p>}
              </div>
              <Button
                disabled={
                  openRequest.isPending ||
                  r.userId === adminId ||
                  user?.role === "admin"
                }
                onClick={() => openRequest.mutate(r)}
              >
                Cấp mật khẩu mới
              </Button>
            </article>
          );
        })}
      </Card>
      <Card className="admin-section">
        <h2>Danh sách người dùng</h2>
        <form
          className="filters"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(
              String(new FormData(e.currentTarget).get("search")).trim(),
            );
          }}
        >
          <input
            type="search"
            name="search"
            aria-label="Tìm người dùng"
            placeholder="Tìm theo tên hoặc email"
            onChange={(e) => {
              if (!e.target.value) setSearch("");
            }}
          />
          <Button type="submit">Tìm</Button>
        </form>
        <ErrorText error={users.error} />
        {users.isLoading && <p>Đang tải người dùng…</p>}
        {users.data?.length === 0 && <Empty>Không tìm thấy người dùng.</Empty>}
        {users.data?.map((user) => (
          <article className="admin-row" key={user.id}>
            <div>
              <strong>{user.fullName}</strong>
              <small>{user.email}</small>
            </div>
            {user.role === "admin" ? (
              <Badge>Quản trị viên</Badge>
            ) : (
              <Button
                onClick={() =>
                  setTarget({ userId: user.id, email: user.email })
                }
              >
                Đặt lại mật khẩu
              </Button>
            )}
          </article>
        ))}
      </Card>
      {target && (
        <ResetPassword target={target} close={() => setTarget(null)} />
      )}
    </>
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
  target: ResetTarget;
  close: () => void;
}) {
  const [password, setPassword] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const save = useMutation({
    mutationFn: () =>
      apiClient.post(
        "/admin/users/" + encodeURIComponent(target.userId) + "/reset-password",
        {
          newPassword: password,
          requestId: target.requestId,
        },
      ),
    onSuccess: async () => {
      await refreshResources(["admin"]);
      notify("Đã cấp mật khẩu mới cho " + target.email + ".");
      close();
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
