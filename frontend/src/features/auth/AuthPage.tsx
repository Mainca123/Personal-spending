import { useState } from "react";
import {
  ArrowRight,
  WalletCards,
  ScanLine,
  ChartNoAxesCombined,
} from "lucide-react";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { authenticate } from "../../lib/api";
import { env } from "../../lib/env";
import { Button, ErrorText } from "../../components/ui";
export default function AuthPage({
  sessionError,
  retry,
}: {
  sessionError: Error | null;
  retry: () => void;
}) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: (body: unknown) => authenticate(register, body),
  });
  return (
    <main className="auth">
      <aside className="auth-art">
        <div className="brand">
          <WalletCards />
          {env.appName}
        </div>
        <div className="art-wallet" aria-hidden="true">
          <div className="paper"></div>
          <div className="wallet-face">
            <WalletCards size={76} />
            <span>₫</span>
          </div>
        </div>
        <div>
          <h2>Tài chính cá nhân</h2>
          <p>
            <ChartNoAxesCombined size={20} /> Theo dõi chi tiêu và ngân sách
          </p>
          <p>
            <ScanLine size={20} /> Ghi giao dịch bằng VietQR
          </p>
        </div>
      </aside>
      <section className="auth-panel">
        <h1>{register ? "Tạo tài khoản" : "Đăng nhập"}</h1>
        {sessionError && (
          <div className="notice warning" role="alert">
            Chưa khôi phục được phiên đăng nhập. {sessionError.message}
            <Button onClick={retry}>Thử lại</Button>
          </div>
        )}
        <p className="muted">
          {register
            ? "Đăng ký để bắt đầu ghi chi tiêu."
            : "Đăng nhập để mở sổ chi tiêu của bạn."}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const values = Object.fromEntries(new FormData(e.currentTarget));
            const schema = z.object({
              email: z.email("Vui lòng nhập email hợp lệ."),
              password: z
                .string()
                .min(
                  register ? 8 : 1,
                  register
                    ? "Mật khẩu cần ít nhất 8 ký tự."
                    : "Vui lòng nhập mật khẩu.",
                ),
              ...(register && {
                fullName: z
                  .string()
                  .trim()
                  .min(1, "Vui lòng nhập họ tên.")
                  .max(120),
              }),
            });
            const result = schema.safeParse(values);
            setError(result.success ? "" : result.error.issues[0].message);
            if (result.success) mutation.mutate(result.data);
          }}
        >
          {register && (
            <label>
              Họ tên
              <input
                name="fullName"
                autoComplete="name"
                required
                maxLength={120}
              />
            </label>
          )}
          <label>
            Email
            <input
              type="email"
              name="email"
              autoComplete="email"
              placeholder="ban@example.com"
              required
            />
          </label>
          <label>
            Mật khẩu
            <input
              type="password"
              name="password"
              autoComplete={register ? "new-password" : "current-password"}
              required
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <ErrorText error={mutation.error} />
          <Button
            type="submit"
            className="primary"
            disabled={mutation.isPending}
          >
            {mutation.isPending
              ? "Đang xử lý…"
              : register
                ? "Tạo tài khoản"
                : "Đăng nhập"}{" "}
            <ArrowRight size={17} />
          </Button>
        </form>
        <Button
          className="link"
          disabled={mutation.isPending}
          onClick={() => {
            setRegister(!register);
            setError("");
            mutation.reset();
          }}
        >
          {register
            ? "Đã có tài khoản? Đăng nhập"
            : "Chưa có tài khoản? Đăng ký"}
        </Button>
      </section>
    </main>
  );
}
