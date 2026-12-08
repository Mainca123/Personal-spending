import { useState } from "react";
import {
  ArrowRight,
  WalletCards,
  Target,
  Flame,
  CheckCircle2,
  Sparkles,
} from "lucide-react";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { apiClient, authenticate } from "../../lib/api";
import { env } from "../../lib/env";
import { AdaptiveDialog, Button, ErrorText } from "../../components/ui";
import { PasswordInput } from "../../components/ui/PasswordInput";
export default function AuthPage({
  sessionError,
  retry,
}: {
  sessionError: Error | null;
  retry: () => void;
}) {
  const [register, setRegister] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: (body: unknown) => authenticate(register, body),
  });
  return (
    <main className="auth">
      <aside className="auth-art">
        <div className="gon-aurora" aria-hidden="true">
          <span className="gon-orb orb-1" />
          <span className="gon-orb orb-2" />
        </div>
        <div className="gon-brand">
          <span className="gon-mark">
            <WalletCards size={20} />
          </span>
          <strong>{env.appName}</strong>
          <span className="gon-tag">Chi tiêu · Mục tiêu · Việc tốt</span>
        </div>

        <div className="gon-preview" aria-hidden="true">
          <div className="gon-preview-head">
            <div>
              <span className="gon-kicker">Hôm nay của bạn</span>
              <h3>Nhịp sống cân bằng</h3>
            </div>
            <span className="gon-streak">
              <Flame size={14} /> 12 ngày
            </span>
          </div>

          <div className="gon-metric">
            <div className="gon-metric-top">
              <span className="gon-metric-label">
                <WalletCards size={15} /> Chi tiêu tháng
              </span>
              <strong>62% hạn mức</strong>
            </div>
            <div className="gon-bar">
              <span style={{ width: "62%" }} />
            </div>
          </div>

          <div className="gon-row">
            <span className="gon-metric-label">
              <Target size={15} /> Mục tiêu hôm nay
            </span>
            <span className="gon-pill">
              <CheckCircle2 size={13} /> 3 / 4 xong
            </span>
          </div>

          <div className="gon-row">
            <span className="gon-metric-label">
              <Sparkles size={15} /> Nhật ký việc tốt
            </span>
            <span className="gon-pill lime">3 / 5 · +20đ</span>
          </div>
        </div>

        <div className="gon-copy">
          <h2>Sống gọn mỗi ngày.</h2>
          <p className="gon-lead">
            Chi tiêu rõ ràng qua VietQR, mục tiêu có hướng, và giữ nhịp việc tốt
            trong cùng một không gian tối giản.
          </p>
          <div className="gon-mobile-pills" aria-hidden="true">
            <span>Chi tiêu &amp; QR</span>
            <span>Mục tiêu</span>
            <span>Việc tốt</span>
          </div>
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
            ? "Tạo không gian Gọn của riêng bạn trong vài giây."
            : "Đăng nhập để tiếp tục nhịp sống gọn gàng của bạn."}
        </p>
        <form
          key={register ? "register" : "login"}
          onSubmit={(e) => {
            e.preventDefault();
            const values = Object.fromEntries(new FormData(e.currentTarget));
            const schema = z.object({
              email: register
                ? z.email("Vui lòng nhập email hợp lệ.")
                : z.string().trim().min(1, "Vui lòng nhập email hoặc tên đăng nhập."),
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
            {register ? "Email" : "Email hoặc tên đăng nhập"}
            <input
              type={register ? "email" : "text"}
              name="email"
              autoComplete={register ? "email" : "username"}
              autoCapitalize="none"
              spellCheck={false}
              placeholder={
                register ? "ban@example.com" : "Nhập email hoặc tên đăng nhập"
              }
              required
            />
          </label>
          <PasswordInput
            label="Mật khẩu"
            name="password"
            autoComplete={register ? "new-password" : "current-password"}
          />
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
        {!register && (
          <Button
            className="link"
            disabled={mutation.isPending}
            onClick={() => setForgot(true)}
          >
            Quên mật khẩu?
          </Button>
        )}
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
      {forgot && <ForgotPassword close={() => setForgot(false)} />}
    </main>
  );
}

function ForgotPassword({ close }: { close: () => void }) {
  const request = useMutation({
    mutationFn: (data: FormData) =>
      apiClient.post("/auth/forgot-password", {
        email: String(data.get("email")).trim(),
        note: String(data.get("note")).trim(),
      }),
  });
  return (
    <AdaptiveDialog
      title="Quên mật khẩu"
      onClose={() => {
        if (!request.isPending) close();
      }}
    >
      {request.isSuccess ? (
        <>
          <p className="notice safe" role="status">
            Đã gửi yêu cầu đến quản trị viên để cấp mật khẩu mới.
          </p>
          <Button onClick={close}>Quay lại đăng nhập</Button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            request.mutate(new FormData(e.currentTarget));
          }}
        >
          <label>
            Email đã đăng ký
            <input type="email" name="email" autoComplete="email" required />
          </label>
          <label>
            Ghi chú (tùy chọn)
            <textarea name="note" rows={3} />
          </label>
          <ErrorText error={request.error} />
          <Button
            type="submit"
            className="primary"
            disabled={request.isPending}
          >
            Gửi yêu cầu
          </Button>
        </form>
      )}
    </AdaptiveDialog>
  );
}
