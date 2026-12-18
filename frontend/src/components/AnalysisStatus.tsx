export interface AnalysisUsage {
  remaining: number;
  unchanged: boolean;
}

export function AnalysisStatus({ usage }: { usage?: AnalysisUsage }) {
  return (
    <small role="status">
      {usage?.unchanged &&
        "Thông tin chưa thay đổi. Đây là kết quả trước, không trừ lượt. "}
      {usage?.remaining === undefined
        ? "5 lượt AI/ngày dùng chung cho chi tiêu, mục tiêu và email."
        : usage.remaining === 0
          ? "Đã hết 5 lượt AI hôm nay. Lượt mới có từ 0 giờ (giờ Việt Nam)."
          : `Còn ${usage.remaining}/5 lượt AI hôm nay.`}
    </small>
  );
}
