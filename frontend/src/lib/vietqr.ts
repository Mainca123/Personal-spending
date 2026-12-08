export interface VietQR {
  isValid: boolean;
  qrType: "static" | "dynamic";
  modifiable: boolean;
  bankBin: string;
  accountNumber: string;
  amount: number | null;
  description: string;
  recipientName: string;
}
const invalid: VietQR = {
  isValid: false,
  qrType: "dynamic",
  modifiable: false,
  bankBin: "",
  accountNumber: "",
  amount: null,
  description: "",
  recipientName: "",
};
function fields(input: string) {
  const chars = Array.from(input),
    tags = new Map<string, string>();
  let offset = 0;
  while (offset < chars.length) {
    const header = chars.slice(offset, offset + 4).join("");
    if (!/^\d{4}$/.test(header)) throw Error("TLV");
    const tag = header.slice(0, 2),
      size = Number(header.slice(2));
    offset += 4;
    if (!size || offset + size > chars.length || tags.has(tag))
      throw Error("TLV");
    tags.set(tag, chars.slice(offset, offset + size).join(""));
    offset += size;
  }
  return tags;
}
function crc16(input: string) {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(input)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++)
      crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return crc.toString(16).padStart(4, "0").toUpperCase();
}
export function parseVietQR(raw: string): VietQR {
  try {
    const tags = fields(raw),
      mode = tags.get("01");
    if (
      (mode !== undefined && !["11", "12"].includes(mode)) ||
      (tags.has("00") && tags.get("00") !== "01")
    )
      return invalid;
    if (
      tags.has("63") &&
      (!/6304[\da-f]{4}$/i.test(raw) ||
        crc16(raw.slice(0, -4)) !== raw.slice(-4).toUpperCase())
    )
      return invalid;
    const merchant = fields(tags.get("38") || "");
    if (merchant.has("00") && merchant.get("00") !== "A000000727")
      return invalid;
    if (tags.has("53") && tags.get("53") !== "704") return invalid;
    const recipient = fields(merchant.get("01") || "");
    const bankBin = recipient.get("00") || "",
      accountNumber = recipient.get("01") || "";
    if (!/^\d{6}$/.test(bankBin) || !/^\w{1,40}$/.test(accountNumber))
      return invalid;
    const text = tags.get("54"),
      amount = text === undefined ? null : Number(text);
    if (
      text !== undefined &&
      (!/^\d+(?:\.0+)?$/.test(text) ||
        !Number.isSafeInteger(amount) ||
        Number(amount) <= 0)
    )
      return invalid;
    const description = fields(tags.get("62") || "").get("08") || "";
    return {
      isValid: true,
      qrType: mode === "12" ? "dynamic" : "static",
      modifiable: mode !== "12" && !description.trim(),
      bankBin,
      accountNumber,
      amount,
      description,
      recipientName: tags.get("59") || "",
    };
  } catch {
    return invalid;
  }
}
