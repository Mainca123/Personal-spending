import type { ReceiptDetails } from "./types";

const TARGET_MAX_BYTES = 880 * 1024; // Comfortably under OCR.space Free tier 1 MB limit

function dataUrlByteSize(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  if (comma === -1) return 0;
  const base64 = dataUrl.slice(comma + 1);
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Không thể đọc tệp ảnh này. Vui lòng chọn ảnh JPG hoặc PNG."));
    };
    img.src = url;
  });
}

export async function compressReceiptImage(file: File): Promise<string> {
  if (file.type && !file.type.startsWith("image/")) {
    throw new Error("Vui lòng chọn tệp hình ảnh (JPG, PNG, WebP).");
  }
  const img = await loadImage(file);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (!width || !height) {
    throw new Error("Ảnh hóa đơn không hợp lệ.");
  }

  const attempts: Array<{ maxEdge: number; quality: number }> = [
    { maxEdge: 1600, quality: 0.84 },
    { maxEdge: 1400, quality: 0.74 },
    { maxEdge: 1200, quality: 0.64 },
    { maxEdge: 1000, quality: 0.54 },
    { maxEdge: 820, quality: 0.45 },
  ];

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Trình duyệt không hỗ trợ xử lý ảnh.");
  }

  let lastDataUrl = "";
  for (const { maxEdge, quality } of attempts) {
    const scale = Math.min(1, maxEdge / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    lastDataUrl = canvas.toDataURL("image/jpeg", quality);
    if (dataUrlByteSize(lastDataUrl) <= TARGET_MAX_BYTES) {
      return lastDataUrl;
    }
  }

  throw new Error(
    "Ảnh hóa đơn vẫn lớn hơn giới hạn 1 MB sau khi nén. Hãy chụp gần hóa đơn hơn.",
  );
}

export function hasReceiptDetails(
  details?: ReceiptDetails | null,
): details is ReceiptDetails {
  if (!details) return false;
  return Boolean(
    details.items?.length || details.merchant?.trim() || details.note?.trim(),
  );
}

export function receiptSummaryLabel(details?: ReceiptDetails | null): string {
  const count = details?.items?.length ?? 0;
  return count > 0 ? `${count} món` : "Chi tiết hóa đơn";
}

export function isEditableExpense(source: string): boolean {
  return source === "manual" || source === "receipt_scan";
}
