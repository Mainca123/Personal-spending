import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../config/db.js";
import { env } from "../../config/env.js";
import { categories } from "../../db/schema.js";
import { ApiError, today } from "../../utils/api.js";
import { aiAvailable, ask } from "../advice/ai.js";

const MAX_IMAGE_BYTES = 980 * 1024; // Safely under OCR.space free tier 1 MB cap
const DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/;
const LOCAL_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const optionalNumber = z
  .union([z.number(), z.string().trim()])
  .optional()
  .nullable()
  .transform((v) => {
    if (v === undefined || v === null || v === "") return undefined;
    const n = typeof v === "number" ? v : Number(v.replace(/[^\d.-]/g, ""));
    return Number.isFinite(n) && n > 0 ? Math.min(n, 10000) : undefined;
  });

const nonNegativeVnd = z
  .union([z.number(), z.string().trim()])
  .transform((v) => {
    if (typeof v === "number") return Math.round(v);
    const digits = v.replace(/[^\d]/g, "");
    return digits ? Number(digits) : 0;
  })
  .pipe(z.number().int().min(0).max(1_000_000_000_000));

const signedVnd = z
  .union([z.number(), z.string().trim()])
  .transform((v) => {
    if (typeof v === "number") return Math.round(v);
    const trimmed = v.trim();
    const neg = trimmed.startsWith("-");
    const digits = trimmed.replace(/[^\d]/g, "");
    if (!digits) return 0;
    const val = Number(digits);
    return neg ? -val : val;
  })
  .pipe(z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000));

export const receiptItemSchema = z.strictObject({
  name: z.string().trim().min(1).max(160),
  quantity: z.coerce.number().positive().max(10000).optional(),
  amount: z.coerce.number().int().min(-1_000_000_000_000).max(1_000_000_000_000),
});

export const receiptDetailsSchema = z.strictObject({
  merchant: z.string().trim().max(120).optional(),
  items: z.array(receiptItemSchema).max(50).default([]),
  note: z.string().trim().max(1000).optional(),
});

export type ReceiptItem = z.infer<typeof receiptItemSchema>;
export type ReceiptDetails = z.infer<typeof receiptDetailsSchema>;

export function normalizeReceiptDetails(
  input: ReceiptDetails | null | undefined,
): ReceiptDetails | null {
  if (!input) return null;
  const merchant = input.merchant?.trim() || undefined;
  const note = input.note?.trim() || undefined;
  const items = (input.items ?? [])
    .map((item) => ({
      name: item.name.trim().slice(0, 160),
      ...(item.quantity && item.quantity !== 1
        ? { quantity: Number(item.quantity) }
        : {}),
      amount: Math.round(Number(item.amount) || 0),
    }))
    .filter((item) => item.name.length > 0)
    .slice(0, 50);

  if (!merchant && !note && items.length === 0) return null;
  return {
    ...(merchant ? { merchant } : {}),
    items,
    ...(note ? { note } : {}),
  };
}

const ocrSpaceResponseSchema = z.object({
  IsErroredOnProcessing: z.boolean().optional(),
  OCRExitCode: z.union([z.number(), z.string()]).optional(),
  ErrorMessage: z.union([z.string(), z.array(z.string())]).optional().nullable(),
  ParsedResults: z
    .array(
      z.object({
        ParsedText: z.string().optional(),
        ErrorMessage: z.string().optional(),
      }),
    )
    .optional(),
});

export function parseOcrSpacePayload(payload: unknown): string {
  const parsed = ocrSpaceResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError(
      502,
      "OCR_RESPONSE",
      "Dịch vụ OCR trả về dữ liệu không hợp lệ. Vui lòng thử lại.",
    );
  }
  const data = parsed.data;
  if (data.IsErroredOnProcessing) {
    const rawMsg = Array.isArray(data.ErrorMessage)
      ? data.ErrorMessage.join("; ")
      : data.ErrorMessage || "";
    if (/file size|1024/i.test(rawMsg)) {
      throw new ApiError(
        413,
        "OCR_IMAGE_TOO_LARGE",
        "Ảnh hóa đơn vượt quá giới hạn 1 MB của OCR.space. Vui lòng thử lại.",
      );
    }
    throw new ApiError(
      502,
      "OCR_FAILED",
      "Không thể đọc chữ từ ảnh hóa đơn. Vui lòng chụp rõ nét hơn và thử lại.",
    );
  }
  const text = (data.ParsedResults ?? [])
    .map((r) => r.ParsedText ?? "")
    .join("\n")
    .trim();
  if (text.length < 4) {
    throw new ApiError(
      422,
      "OCR_EMPTY",
      "Không tìm thấy nội dung chữ trên ảnh hóa đơn. Hãy chụp rõ nét và đủ sáng hơn.",
    );
  }
  return text.slice(0, 12000);
}

export async function extractTextWithOcrSpace(
  imageDataUrl: string,
): Promise<string> {
  if (!env.OCR_SPACE_API_KEY) {
    throw new ApiError(
      503,
      "OCR_DISABLED",
      "Máy chủ chưa cấu hình OCR_SPACE_API_KEY để quét hóa đơn.",
    );
  }
  const match = DATA_URL_RE.exec(imageDataUrl.trim());
  if (!match) {
    throw new ApiError(
      400,
      "INVALID_IMAGE",
      "Định dạng ảnh không hợp lệ. Chỉ hỗ trợ JPG, PNG hoặc WebP.",
    );
  }
  const cleanBase64 = match[2].replace(/\s+/g, "");
  const bytes = Buffer.byteLength(cleanBase64, "base64");
  if (bytes === 0 || bytes > MAX_IMAGE_BYTES) {
    throw new ApiError(
      413,
      "OCR_IMAGE_TOO_LARGE",
      "Ảnh hóa đơn quá lớn (tối đa 1 MB với OCR.space miễn phí).",
    );
  }

  const form = new FormData();
  form.set("base64Image", `data:image/${match[1]};base64,${cleanBase64}`);
  form.set("OCREngine", "2");
  form.set("language", "auto");
  form.set("isTable", "true");
  form.set("scale", "true");

  const signal = AbortSignal.timeout(30000);
  let response: Response;
  try {
    response = await fetch(env.OCR_SPACE_ENDPOINT, {
      method: "POST",
      headers: { apikey: env.OCR_SPACE_API_KEY },
      body: form,
      signal,
    });
  } catch (error) {
    if (
      signal.aborted ||
      (error instanceof Error && error.name === "TimeoutError")
    ) {
      throw new ApiError(
        504,
        "OCR_TIMEOUT",
        "Dịch vụ OCR phản hồi quá chậm. Vui lòng thử lại.",
      );
    }
    throw new ApiError(
      502,
      "OCR_CONNECTION",
      "Không thể kết nối dịch vụ OCR.space. Vui lòng thử lại sau.",
    );
  }

  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 401 || response.status === 403) {
      throw new ApiError(
        502,
        "OCR_AUTH",
        "OCR_SPACE_API_KEY không hợp lệ hoặc đã bị vô hiệu hóa.",
      );
    }
    if (response.status === 429) {
      throw new ApiError(
        503,
        "OCR_RATE_LIMIT",
        "Dịch vụ OCR đang hết hạn mức tạm thời. Vui lòng thử lại sau.",
      );
    }
    throw new ApiError(
      502,
      "OCR_UPSTREAM",
      "Dịch vụ OCR.space đang gặp sự cố. Vui lòng thử lại sau.",
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(
      502,
      "OCR_RESPONSE",
      "Phản hồi từ dịch vụ OCR không hợp lệ.",
    );
  }
  return parseOcrSpacePayload(payload);
}

const aiReceiptSchema = z.object({
  totalAmount: nonNegativeVnd.optional().default(0),
  merchant: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v ?? "").trim().slice(0, 120)),
  description: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v ?? "").trim().slice(0, 140)),
  categoryIndex: z
    .union([z.number().int(), z.string().trim()])
    .nullable()
    .optional()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const n = typeof v === "number" ? v : Number(v);
      return Number.isInteger(n) && n >= 0 ? n : null;
    }),
  transactionDate: z
    .string()
    .nullable()
    .optional()
    .transform((v) => {
      const trimmed = (v ?? "").trim();
      if (!LOCAL_DATETIME_RE.test(trimmed)) return null;
      const parsed = new Date(trimmed + ":00+07:00");
      return Number.isNaN(parsed.getTime()) ? null : trimmed;
    }),
  items: z
    .array(
      z.object({
        name: z
          .string()
          .trim()
          .max(160)
          .transform((s) => s.replace(/[\r\n\t]+/g, " ")),
        quantity: optionalNumber,
        amount: signedVnd.optional().default(0),
      }),
    )
    .optional()
    .default([]),
  note: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v ?? "").trim().slice(0, 500)),
});

export interface ScannedReceiptResult {
  amount: number;
  description: string;
  categoryId: string | null;
  transactionDate: string | null;
  receiptDetails: ReceiptDetails | null;
}

export function normalizeParsedReceipt(
  raw: z.infer<typeof aiReceiptSchema>,
  userCategories: Array<{ id: string; name: string }>,
): ScannedReceiptResult {
  const details = normalizeReceiptDetails({
    merchant: raw.merchant || undefined,
    items: raw.items
      .filter((i) => i.name.trim().length > 0)
      .map((i) => ({
        name: i.name,
        ...(i.quantity ? { quantity: i.quantity } : {}),
        amount: i.amount,
      })),
    note: raw.note || undefined,
  });

  const itemsSum = (details?.items ?? []).reduce(
    (sum, item) => sum + item.amount,
    0,
  );
  const amount = raw.totalAmount > 0 ? raw.totalAmount : Math.max(0, itemsSum);

  // Ensure sum(items) always matches the main total amount exactly (even at 50 items!).
  if (details && details.items.length > 0 && amount > 0 && itemsSum !== amount) {
    const kept = details.items.slice(0, 49);
    const keptSum = kept.reduce((sum, item) => sum + item.amount, 0);
    const diff = amount - keptSum;
    if (diff !== 0) {
      details.items = [
        ...kept,
        {
          name: diff > 0 ? "Thuế / Phí / Chênh lệch" : "Giảm giá / Điều chỉnh",
          amount: diff,
        },
      ];
    } else {
      details.items = kept;
    }
  }

  const description =
    raw.description ||
    details?.merchant ||
    (details && details.items.length > 0
      ? `Hóa đơn (${details.items.length} món)`
      : "Hóa đơn mua hàng");

  const categoryId =
    raw.categoryIndex !== null &&
    raw.categoryIndex >= 0 &&
    raw.categoryIndex < userCategories.length
      ? userCategories[raw.categoryIndex].id
      : null;

  return {
    amount,
    description: description.slice(0, 500),
    categoryId,
    transactionDate: raw.transactionDate,
    receiptDetails: details,
  };
}

const RECEIPT_AI_INSTRUCTION = [
  "Phân tích văn bản OCR từ hóa đơn mua hàng Việt Nam thành 1 khoản chi duy nhất.",
  "Trả về đúng JSON có các khóa: totalAmount, merchant, description, categoryIndex, transactionDate, items, note.",
  "- totalAmount: số nguyên VNĐ là tổng tiền thực trả cuối cùng (sau giảm giá/VAT; không lấy tiền khách đưa hoặc tiền thối).",
  "- merchant: tên cửa hàng/quán ngắn gọn, chuỗi rỗng nếu không rõ.",
  "- description: tiêu đề ngắn gọn cho khoản chi (ưu tiên tên cửa hàng hoặc mô tả ngắn, tối đa 80 ký tự).",
  "- categoryIndex: số nguyên index của danh mục phù hợp nhất trong danh sách categories gửi kèm, hoặc null nếu không chắc.",
  "- transactionDate: chuỗi YYYY-MM-DDTHH:mm theo giờ Việt Nam nếu trên hóa đơn có ngày giờ, ngược lại null.",
  "- items: mảng các món/mặt hàng nhỏ [{name, quantity, amount}] (sửa lỗi chính tả OCR rõ ràng; quantity là số lượng nếu >1; amount là thành tiền VNĐ nguyên; tổng toàn bộ amount trong items PHẢI bằng đúng totalAmount — nếu có giảm giá/VAT/phí ship thì thêm dòng điều chỉnh tương ứng với số âm cho giảm giá; không đưa dòng tổng cộng/tiền thối vào items).",
  "- note: ghi chú phụ ngắn gọn nếu có giảm giá/VAT/phí giao hàng, chuỗi rỗng nếu không có.",
].join(" ");

export async function scanReceiptImage(
  userId: string,
  imageDataUrl: string,
): Promise<ScannedReceiptResult> {
  if (!aiAvailable()) {
    throw new ApiError(
      503,
      "AI_DISABLED",
      "Máy chủ chưa cấu hình mô hình AI để phân tích hóa đơn.",
    );
  }

  const [ocrText, userCategories] = await Promise.all([
    extractTextWithOcrSpace(imageDataUrl),
    db
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(eq(categories.userId, userId))
      .orderBy(asc(categories.sortOrder), asc(categories.name)),
  ]);

  const parsed = await ask(
    RECEIPT_AI_INSTRUCTION,
    {
      today: today(),
      timezone: env.APP_TIMEZONE,
      categories: userCategories.map((c, index) => ({ index, name: c.name })),
      ocrText,
    },
    aiReceiptSchema,
  );

  const normalized = normalizeParsedReceipt(parsed, userCategories);
  if (normalized.amount <= 0) {
    throw new ApiError(
      422,
      "RECEIPT_NO_AMOUNT",
      "Không xác định được tổng tiền từ hóa đơn. Vui lòng chụp rõ phần tổng tiền và thử lại.",
    );
  }
  return normalized;
}
