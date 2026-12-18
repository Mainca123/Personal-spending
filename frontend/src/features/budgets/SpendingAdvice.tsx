import { Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Button, Card, ErrorText } from "../../components/ui";
import { apiClient } from "../../lib/api";
import { money } from "../../lib/format";

export type Proposal = {
  categoryId: string | null;
  categoryName: string;
  amountLimit: number;
  reason: string;
};
interface Advice {
  summary: string;
  suggestions: string[];
  budgets: Proposal[];
}
export function SpendingAdvice({
  month,
  choose,
}: {
  month: string;
  choose: (suggestion: Proposal) => void;
}) {
  const ai = useMutation({
    mutationFn: () => apiClient.post<Advice>("/ai/spending", { month }),
  });
  return (
    <Card className="coach-panel">
      <h2>
        <Sparkles size={19} />
        Gợi ý chi tiêu
      </h2>
      <p className="muted">
        Phân tích tháng {month.slice(5)}/{month.slice(0, 4)} qua 9Router bằng
        tổng chi theo ngày, danh mục và ngân sách. Không gửi nội dung giao dịch.
      </p>
      <Button onClick={() => ai.mutate()} disabled={ai.isPending}>
        {ai.isPending
          ? "Đang phân tích…"
          : ai.data
            ? "Phân tích lại"
            : "Phân tích bằng AI"}
      </Button>
      <ErrorText error={ai.error} />
      {ai.data && (
        <div className="coach-results" aria-live="polite">
          <p>{ai.data.summary}</p>
          <ul>
            {ai.data.suggestions.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
          {ai.data.budgets.map((item) => (
            <div className="coach-proposal" key={item.categoryId ?? "all"}>
              <strong>
                {item.categoryName} · {money(item.amountLimit)}
              </strong>
              <p>{item.reason}</p>
              {item.categoryId && (
                <Link
                  className="pocket-link"
                  to={"/expenses?category=" + item.categoryId}
                >
                  Xem các khoản chi
                </Link>
              )}
              <Button onClick={() => choose(item)}>Xem và chỉnh hạn mức</Button>
            </div>
          ))}
          <small>Đề xuất chỉ có hiệu lực sau khi bạn lưu.</small>
        </div>
      )}
    </Card>
  );
}
