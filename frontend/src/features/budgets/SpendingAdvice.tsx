import { Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Button, Card, ErrorText } from "../../components/ui";
import {
  AnalysisStatus,
  type AnalysisUsage,
} from "../../components/AnalysisStatus";
import { apiClient } from "../../lib/api";
import { money } from "../../lib/format";

export type Proposal = {
  categoryId: string | null;
  categoryName: string;
  amountLimit: number;
  reason: string;
};
interface Advice extends AnalysisUsage {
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
        Tháng {month.slice(5)}/{month.slice(0, 4)} · AI chỉ nhận tổng chi và
        ngân sách, không nhận nội dung giao dịch.
      </p>
      <Button onClick={() => ai.mutate()} disabled={ai.isPending}>
        {ai.isPending
          ? "Đang phân tích…"
          : ai.data
            ? "Phân tích lại"
            : "Phân tích bằng AI"}
      </Button>
      <ErrorText error={ai.error} />
      {!ai.error && !ai.isPending && <AnalysisStatus usage={ai.data} />}
      {ai.data && (
        <div className="coach-results" aria-live="polite">
          <strong>{ai.data.summary}</strong>
          {ai.data.suggestions.length > 0 && (
            <ul>
              {ai.data.suggestions.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          )}
          {ai.data.budgets.map((item) => (
            <div className="coach-proposal" key={item.categoryId ?? "all"}>
              <strong>
                {item.categoryName} · {money(item.amountLimit)}/tháng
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
        </div>
      )}
    </Card>
  );
}
