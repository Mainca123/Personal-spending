import { describe, expect, it } from "vitest";
import {
  normalizeParsedReceipt,
  normalizeReceiptDetails,
  parseOcrSpacePayload,
} from "./receipt.js";

describe("receipt OCR & AI normalization", () => {
  it("extracts text from valid OCR.space payload", () => {
    const text = parseOcrSpacePayload({
      IsErroredOnProcessing: false,
      OCRExitCode: 1,
      ParsedResults: [
        { ParsedText: "WINMART+\nSua tuoi  32.000\nTong cong  32.000" },
      ],
    });
    expect(text).toContain("WINMART+");
    expect(text).toContain("32.000");
  });

  it("throws 413 when OCR.space reports file size exceeded", () => {
    expect(() =>
      parseOcrSpacePayload({
        IsErroredOnProcessing: true,
        ErrorMessage: ["File size exceeds the maximum permissible file size limit of 1024 KB"],
      }),
    ).toThrow(/1 MB/);
  });

  it("normalizes AI receipt output, maps category, and hides sub-items in receiptDetails", () => {
    const categories = [
      { id: "cat-food", name: "Ăn uống" },
      { id: "cat-move", name: "Đi lại" },
    ];
    const result = normalizeParsedReceipt(
      {
        totalAmount: 99000,
        merchant: "WinMart",
        description: "Mua đồ siêu thị WinMart",
        categoryIndex: 0,
        transactionDate: "2026-12-29T14:20",
        items: [
          { name: "Sữa tươi Vinamilk", quantity: 2, amount: 64000 },
          { name: "Trứng gà 10 quả", quantity: 1, amount: 35000 },
        ],
        note: "Đã bao gồm VAT",
      },
      categories,
    );

    expect(result.amount).toBe(99000);
    expect(result.categoryId).toBe("cat-food");
    expect(result.description).toBe("Mua đồ siêu thị WinMart");
    expect(result.transactionDate).toBe("2026-12-29T14:20");
    expect(result.receiptDetails).toEqual({
      merchant: "WinMart",
      items: [
        { name: "Sữa tươi Vinamilk", quantity: 2, amount: 64000 },
        { name: "Trứng gà 10 quả", amount: 35000 },
      ],
      note: "Đã bao gồm VAT",
    });
  });

  it("falls back to sum of items if AI totalAmount is 0", () => {
    const result = normalizeParsedReceipt(
      {
        totalAmount: 0,
        merchant: "Highlands Coffee",
        description: "",
        categoryIndex: 99,
        transactionDate: null,
        items: [
          { name: "Phin sữa đá", quantity: 1, amount: 39000 },
          { name: "Bánh mì que", quantity: 1, amount: 19000 },
        ],
        note: "",
      },
      [{ id: "cat-1", name: "Cà phê" }],
    );
    expect(result.amount).toBe(58000);
    expect(result.categoryId).toBeNull();
    expect(result.description).toBe("Highlands Coffee");
  });

  it("reconciles difference so sum of sub-items always equals totalAmount", () => {
    const result = normalizeParsedReceipt(
      {
        totalAmount: 90000,
        merchant: "WinMart",
        description: "WinMart",
        categoryIndex: 0,
        transactionDate: null,
        items: [
          { name: "Sữa tươi", quantity: 1, amount: 60000 },
          { name: "Bánh mì", quantity: 1, amount: 40000 },
        ],
        note: "Giảm giá 10.000đ",
      },
      [{ id: "cat-1", name: "Ăn uống" }],
    );
    expect(result.amount).toBe(90000);
    const sum = (result.receiptDetails?.items ?? []).reduce(
      (s, i) => s + i.amount,
      0,
    );
    expect(sum).toBe(90000);
    expect(result.receiptDetails?.items.at(-1)?.amount).toBe(-10000);
  });

  it("returns null for empty receiptDetails", () => {
    expect(normalizeReceiptDetails({ items: [] })).toBeNull();
    expect(
      normalizeReceiptDetails({ merchant: "  ", items: [], note: "" }),
    ).toBeNull();
  });
});
