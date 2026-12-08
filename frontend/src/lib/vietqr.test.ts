import { describe, it, expect } from "vitest";
import { parseVietQR } from "./vietqr";
import { bankDeeplink } from "./deeplink";
const field = (tag: string, value: string) =>
  tag + Array.from(value).length.toString().padStart(2, "0") + value;
const bank = field(
  "38",
  field("00", "A000000727") +
    field("01", field("00", "970415") + field("01", "00123456")),
);
const qr = (mode: string, desc = "") =>
  "000201" +
  field("01", mode) +
  bank +
  field("54", "45000") +
  field("59", "Cửa hàng") +
  (desc ? field("62", field("08", desc)) : "");
describe("VietQR", () => {
  it("đọc QR tĩnh và giữ số 0 đầu STK", () =>
    expect(parseVietQR(qr("11"))).toEqual({
      isValid: true,
      modifiable: true,
      qrType: "static",
      bankBin: "970415",
      accountNumber: "00123456",
      amount: 45000,
      description: "",
      recipientName: "Cửa hàng",
    }));
  it.each([
    ["12", ""],
    ["12", "Đơn #12 & 3"],
    ["11", " A+B "],
  ])("bảo toàn nội dung của QR %s", (mode, description) => {
    const result = parseVietQR(qr(mode, description));
    expect(result).toMatchObject({
      isValid: true,
      modifiable: false,
      description,
    });
    expect(
      new URL(
        bankDeeplink(
          "icb",
          result.accountNumber,
          result.bankBin,
          result.amount,
          description,
        ),
      ).searchParams.get("tn"),
    ).toBe(description);
  });
  it.each([
    "",
    "not-qr",
    qr("11").slice(0, -1),
    qr("11") + "63040000",
    qr("13"),
    qr("11") + bank,
  ])("từ chối dữ liệu lỗi", (raw) =>
    expect(parseVietQR(raw)).toMatchObject({
      isValid: false,
      modifiable: false,
    }),
  );
});
