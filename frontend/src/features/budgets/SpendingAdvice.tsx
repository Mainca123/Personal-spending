import { useState } from "react";
import {
  Flame,
  Receipt,
  Repeat,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button, Card, ErrorText } from "../../components/ui";
import {
  AnalysisStatus,
  type AnalysisUsage,
} from "../../components/AnalysisStatus";
import { apiClient, useAuth } from "../../lib/api";
import { money } from "../../lib/format";
import {
  SpendingInsightsCharts,
  type SpendingVisuals,
} from "./SpendingInsightsCharts";
import "./advice.css";

export type Proposal = {
  categoryId: string | null;
  categoryName: string;
  amountLimit: number;
  currentBudget?: number | null;
  reason: string;
};

interface InsightCard {
  tag: "pace" | "leak" | "trend" | "group" | "receipt" | "goal";
  severity: "safe" | "warning" | "danger";
  title: string;
  detail: string;
  actionLabel?: string;
  actionTo?: string;
}

interface Advice extends AnalysisUsage {
  summary: string;
  insights?: InsightCard[];
  suggestions: string[];
  budgets: Proposal[];
  visuals?: SpendingVisuals;
}

const TAG_META: Record<
  InsightCard["tag"],
  { label: string; icon: typeof TrendingUp }
> = {
  pace: { label: "Tốc độ chi", icon: TrendingUp },
  leak: { label: "Rò rỉ nhỏ", icon: Repeat },
  trend: { label: "Xu hướng", icon: TrendingUp },
  group: { label: "Chi nhóm", icon: Users },
  receipt: { label: "Hóa đơn", icon: Receipt },
  goal: { label: "Mục tiêu", icon: Target },
};

export function SpendingAdvice({
  month,
  choose,
}: {
  month: string;
  choose: (suggestion: Proposal) => void;
}) {
  const userId = useAuth((s) => s.session?.user.id);
  const [includeReceipts, setIncludeReceipts] = useState(false);

  // Instant free visual preview (uses 0 AI quota).
  const preview = useQuery({
    queryKey: ["ai-spending-preview", userId, month, includeReceipts],
    queryFn: () =>
      apiClient.get<SpendingVisuals>(
        `/ai/spending/preview?month=${month}&includeReceipts=${includeReceipts ? "true" : "false"}`,
      ),
    enabled: Boolean(userId),
    staleTime: 30_000,
  });

  const ai = useMutation({
    mutationFn: () =>
      apiClient.post<Advice>("/ai/spending", { month, includeReceipts }),
  });

  const visuals = ai.data?.visuals ?? preview.data;

  return (
    <Card className="coach-panel ai-redesign">
      <div className="ai-top-bar">
        <div>
          <h2>
            <Sparkles size={19} />
            Gợi ý chi tiêu thông minh
          </h2>
          <p className="muted">
            Tháng {month.slice(5)}/{month.slice(0, 4)} · Kết hợp tốc độ chi,
            thói quen, xu hướng 3 tháng, chi tiêu nhóm &amp; mục tiêu.
          </p>
        </div>
        <div className="ai-top-actions">
          <Button
            className="primary"
            onClick={() => ai.mutate()}
            disabled={ai.isPending}
          >
            <Sparkles size={15} />
            {ai.isPending
              ? "Đang phân tích…"
              : ai.data
                ? "Phân tích lại"
                : "Phân tích bằng AI"}
          </Button>
        </div>
      </div>

      <label className="ai-privacy-toggle">
        <input
          type="checkbox"
          checked={includeReceipts}
          disabled={ai.isPending}
          onChange={(e) => setIncludeReceipts(e.currentTarget.checked)}
        />
        <ShieldCheck size={15} aria-hidden="true" />
        <span>
          Cho phép AI đọc <strong>top cửa hàng &amp; món lặp lại</strong> trên
          hóa đơn (chỉ gửi thống kê tổng hợp, không gửi ảnh hay thông tin ngân
          hàng)
        </span>
      </label>

      <ErrorText error={ai.error || preview.error} />
      {!ai.error && !ai.isPending && <AnalysisStatus usage={ai.data} />}

      {ai.data && (
        <div className="coach-results ai-results" aria-live="polite">
          <div className="ai-headline-box">
            <strong>{ai.data.summary}</strong>
          </div>

          {ai.data.insights && ai.data.insights.length > 0 && (
            <div className="ai-insight-grid">
              {ai.data.insights.map((ins, idx) => {
                const meta = TAG_META[ins.tag] ?? TAG_META.trend;
                const Icon = meta.icon;
                return (
                  <article
                    key={`${ins.tag}-${idx}`}
                    className={`ai-insight-card ${ins.severity}`}
                  >
                    <div className="ai-insight-top">
                      <span className="ai-insight-tag">
                        <Icon size={12} aria-hidden="true" />
                        {meta.label}
                      </span>
                      {ins.severity === "danger" && (
                        <Flame size={14} className="neg-text" aria-hidden="true" />
                      )}
                    </div>
                    <strong>{ins.title}</strong>
                    <p>{ins.detail}</p>
                    {ins.actionTo && ins.actionLabel && (
                      <Link className="pocket-link" to={ins.actionTo}>
                        {ins.actionLabel} →
                      </Link>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {ai.data.suggestions.length > 0 && (
            <div className="ai-actions-box">
              <span className="field-label">Việc nên làm ngay</span>
              <ul>
                {ai.data.suggestions.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {ai.data.budgets.length > 0 && (
            <div className="ai-proposals-grid">
              {ai.data.budgets.map((item) => (
                <div
                  className="coach-proposal ai-proposal-card"
                  key={item.categoryId ?? "all"}
                >
                  <div className="ai-proposal-head">
                    <strong>{item.categoryName}</strong>
                    <span className="ai-proposal-amt">
                      {money(item.amountLimit)}/tháng
                    </span>
                  </div>
                  {item.currentBudget ? (
                    <small className="muted">
                      Hạn mức hiện tại: {money(item.currentBudget)}
                    </small>
                  ) : (
                    <small className="muted">Chưa đặt hạn mức</small>
                  )}
                  <p>{item.reason}</p>
                  <div className="chips">
                    <Button className="primary" onClick={() => choose(item)}>
                      Áp dụng / chỉnh hạn mức
                    </Button>
                    {item.categoryId && (
                      <Link
                        className="pocket-link"
                        to={"/expenses?category=" + item.categoryId}
                      >
                        Xem khoản chi
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {preview.isLoading && !visuals && (
        <small className="muted">Đang tải biểu đồ trực quan…</small>
      )}
      {visuals && <SpendingInsightsCharts visuals={visuals} />}
    </Card>
  );
}
