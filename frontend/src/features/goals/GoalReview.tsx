import { Sparkles } from "lucide-react";
import { Button, ErrorText } from "../../components/ui";
import {
  AnalysisStatus,
  type AnalysisUsage,
} from "../../components/AnalysisStatus";
import { apiClient } from "../../lib/api";
import { useWrite } from "../../lib/data";
import type { Goal } from "./data";

export function GoalReview({
  goal,
  disabled = false,
}: {
  goal: Goal;
  disabled?: boolean;
}) {
  const review = useWrite(
    () => apiClient.post<AnalysisUsage>("/goals/" + goal.id + "/review", {}),
    undefined,
    ["goals"],
  );
  const result = goal.review;
  return (
    <div className="coach-results goal-review">
      {goal.steps && (
        <strong>
          Đã xong {goal.steps.done}/{goal.steps.total} bước ngày và tháng
        </strong>
      )}
      {result ? (
        <div aria-live="polite">
          <strong>
            AI đánh giá {result.progress}% ·{" "}
            {result.ready ? "Đủ căn cứ" : "Chưa đủ căn cứ"}
          </strong>
          <progress
            aria-label="Tiến độ do AI đánh giá"
            value={result.progress}
            max={100}
          />
          <p>{result.reason}</p>
          <p>
            <b>Bước tiếp theo</b> · {result.nextStep}
          </p>
        </div>
      ) : (
        <p>
          {!goal.steps?.done
            ? "Cần hoàn thành ít nhất một mục tiêu con trước khi có thể hoàn thành mục tiêu này."
            : "Nhờ AI kiểm tra kết quả các bước để mở nút hoàn thành khi đủ căn cứ."}
        </p>
      )}
      {!result && (
        <small>AI nhận tên, ghi chú, tiến độ và lý do chưa hoàn thành của nhóm mục tiêu này.</small>
      )}
      <ErrorText error={review.error} />
      {!review.error && !review.isPending && (
        <AnalysisStatus usage={result ? review.data : undefined} />
      )}
      <Button
        onClick={() => review.mutate()}
        disabled={disabled || review.isPending}
      >
        <Sparkles size={16} />
        {review.isPending
          ? "Đang đánh giá…"
          : result
            ? "Đánh giá lại"
            : "Đánh giá với AI"}
      </Button>
    </div>
  );
}
