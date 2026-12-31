import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { BellRing } from "lucide-react";
import { Button, Card, ErrorText, notify } from "../../components/ui";
import { apiClient } from "../../lib/api";
import { useData, useWrite } from "../../lib/data";
import { TimeWheelPicker } from "../../components/ui/TimeWheelPicker";

interface Schedule {
  enabled: boolean;
  time: string;
  frequency: string;
  verified: boolean;
  timezone: string;
  mailAvailable: boolean;
  aiAvailable: boolean;
}
export function ReminderSettings() {
  const settings = useData<Schedule>("/reminders");
  return (
    <Card className="coach-panel">
      <h2>
        <BellRing size={19} />
        Nhắc việc qua email
      </h2>
      <ErrorText error={settings.error} />
      {settings.data ? (
        <ScheduleForm settings={settings.data} />
      ) : (
        settings.isLoading && "Đang tải lịch…"
      )}
    </Card>
  );
}
function ScheduleForm({ settings: s }: { settings: Schedule }) {
  const [enabled, setEnabled] = useState(s.enabled);
  const [time, setTime] = useState(s.time);
  const [frequency, setFrequency] = useState(s.frequency);
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const send = useMutation({
    mutationFn: () => apiClient.post("/reminders/code", {}),
    onSuccess: () => {
      setCodeSent(true);
      notify("Đã gửi mã xác nhận đến email tài khoản.");
    },
  });
  const save = useWrite(
    () =>
      apiClient.patch("/reminders", {
        enabled,
        time,
        frequency,
        ...(enabled && !s.verified ? { code: code.trim() } : {}),
      }),
    () => {
      setCode("");
      setCodeSent(false);
      notify("Đã lưu lịch nhắc.");
    },
    ["reminders"],
  );
  const needsVerification = enabled && !s.verified;
  const showDirectSave =
    !needsVerification && (s.verified || s.enabled !== enabled);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (needsVerification && (!s.mailAvailable || !codeSent)) return;
        save.mutate();
      }}
    >
      <fieldset disabled={save.isPending || send.isPending}>
        <label className="check">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          Nhắc tôi mỗi ngày
        </label>
        <p className="muted">
          Chỉ gửi khi còn mục tiêu hôm nay chưa chấm, giao dịch chờ xác nhận
          trong ngày hoặc nhật ký chưa đủ hai mục. Qua 0 giờ, mục tiêu chưa chấm
          sẽ bị khóa và tính 0%.
        </p>
        {enabled && (
          <>
            <div className="field-group">
              <span className="field-label">
                Giờ gửi (
                {s.timezone === "Asia/Ho_Chi_Minh"
                  ? "giờ Việt Nam"
                  : s.timezone}
                )
              </span>
              <TimeWheelPicker
                timeZone={s.timezone}
                hour={time.slice(0, 2)}
                minute={time.slice(3)}
                onChange={(hour, minute) => setTime(hour + ":" + minute)}
              />
            </div>
            <label>
              Kèm phân tích chi tiêu và mục tiêu
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value)}
              >
                <option value="off">Chỉ nhắc việc</option>
                <option value="daily">Mỗi ngày</option>
                <option value="weekly">Chủ nhật hằng tuần</option>
                <option value="monthly">Ngày cuối tháng</option>
              </select>
            </label>
            {frequency !== "off" && (
              <small>
                {!s.aiAvailable
                  ? "AI chưa được cấu hình. Tạm thời chỉ gửi lời nhắc. "
                  : ""}
                AI nhận tổng chi theo nhóm và ngày, ngân sách, tên và tiến độ
                mục tiêu. Gợi ý mới qua email dùng 1 trong 5 lượt AI mỗi ngày.
              </small>
            )}
            {s.verified && (
              <p className="notice safe" role="status">
                Email đã xác nhận.
              </p>
            )}
            {needsVerification && (
              <div className="coach-proposal">
                {!codeSent ? (
                  <>
                    <strong>Xác nhận email để bật lịch nhắc</strong>
                    {s.mailAvailable ? (
                      <small>
                        Gửi mã 6 chữ số tới email tài khoản. Sau khi nhập mã,
                        lịch nhắc sẽ được lưu và kích hoạt.
                      </small>
                    ) : (
                      <p className="notice warning" role="status">
                        Máy chủ chưa cấu hình gửi thư (Resend) nên chưa thể gửi
                        mã xác nhận.
                      </p>
                    )}
                    <Button
                      className="primary"
                      type="button"
                      onClick={() => send.mutate()}
                      disabled={send.isPending || !s.mailAvailable}
                    >
                      {send.isPending
                        ? "Đang gửi mã…"
                        : "Gửi mã xác nhận email"}
                    </Button>
                    <ErrorText error={send.error} />
                  </>
                ) : (
                  <>
                    <strong>Nhập mã xác nhận đã gửi</strong>
                    <small>
                      Mã 6 chữ số có hiệu lực trong 10 phút. Kiểm tra hộp thư
                      (kể cả mục Spam).
                    </small>
                    <label>
                      Mã xác nhận (6 chữ số)
                      <input
                        autoComplete="one-time-code"
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        placeholder="000000"
                        value={code}
                        onChange={(e) =>
                          setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        required
                      />
                    </label>
                    <ErrorText error={save.error} />
                    <Button
                      className="primary"
                      type="submit"
                      disabled={code.length !== 6 || save.isPending}
                    >
                      {save.isPending
                        ? "Đang xác nhận…"
                        : "Xác nhận & lưu lịch nhắc"}
                    </Button>
                    <Button
                      type="button"
                      onClick={() => send.mutate()}
                      disabled={send.isPending}
                    >
                      {send.isPending ? "Đang gửi lại…" : "Gửi lại mã"}
                    </Button>
                    <ErrorText error={send.error} />
                  </>
                )}
              </div>
            )}
          </>
        )}
        {showDirectSave && (
          <>
            <ErrorText error={save.error} />
            <Button className="primary" type="submit" disabled={save.isPending}>
              {save.isPending ? "Đang lưu…" : "Lưu lịch nhắc"}
            </Button>
          </>
        )}
      </fieldset>
    </form>
  );
}
