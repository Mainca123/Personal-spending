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
  const send = useMutation({
    mutationFn: () => apiClient.post("/reminders/code", {}),
    onSuccess: () => notify("Đã gửi mã đến email tài khoản."),
  });
  const save = useWrite(
    () =>
      apiClient.patch("/reminders", {
        enabled,
        time,
        frequency,
        ...(enabled && !s.verified ? { code } : {}),
      }),
    () => {
      setCode("");
      notify("Đã lưu lịch nhắc.");
    },
    ["reminders"],
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <fieldset disabled={save.isPending}>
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
        {!s.mailAvailable && (
          <small>Máy chủ chưa cấu hình gửi thư qua Resend.</small>
        )}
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
            {!s.verified && (
              <>
                <Button
                  onClick={() => send.mutate()}
                  disabled={send.isPending || !s.mailAvailable}
                >
                  {send.isSuccess ? "Gửi lại mã" : "Gửi mã xác nhận email"}
                </Button>
                <ErrorText error={send.error} />
                <label>
                  Mã xác nhận có hiệu lực 10 phút
                  <input
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    required
                  />
                </label>
              </>
            )}
          </>
        )}
        <ErrorText error={save.error} />
        <Button
          className="primary"
          type="submit"
          disabled={enabled && !s.mailAvailable}
        >
          Lưu lịch nhắc
        </Button>
      </fieldset>
    </form>
  );
}
