const BIN_TO_VIETQR_APP: Record<string, string> = {
  "970415": "icb", // VietinBank
  "970436": "vcb", // Vietcombank
  "970418": "bidv", // BIDV
  "970422": "mb", // MBBank
  "970407": "tcb", // Techcombank
  "970416": "acb", // ACB
  "970432": "vpb", // VPBank
  "970423": "tpb", // TPBank
  "970403": "stb", // Sacombank
  "970426": "msb", // MSB
  "970441": "vib", // VIB
  "970437": "hdb", // HDBank
  "970448": "ocb", // OCB
  "970443": "shb", // SHB
  "970405": "vba", // Agribank
  "546034": "cake", // Cake by VPBank
  "970431": "eib", // Eximbank
  "970449": "lpb", // LPBank
  "970428": "nab", // Nam A Bank
  "970440": "seab", // SeABank
  "970424": "shbvn", // Shinhan Bank
  "970454": "vccb", // BVBank / Timo
  "970414": "oceanbank", // OceanBank
  "970406": "dab", // DongA Bank
  "970429": "scb", // SCB
  "970419": "ncb", // NCB
  "970425": "abb", // ABBank
  "970409": "bab", // Bac A Bank
  "970438": "bvb", // BaoViet Bank
  "970452": "klb", // KienlongBank
  "970412": "pvcb", // PVcomBank
  "970433": "vietbank", // VietBank
  "970427": "vab", // VietABank
  "970430": "pgb", // PGBank
  "970400": "sgicb", // SaigonBank
  "970458": "uob", // UOB
  "970457": "wvn", // Woori Bank
};

export function resolveBankSlug(binOrCode: string): string {
  const clean = binOrCode.trim();
  return BIN_TO_VIETQR_APP[clean] || clean.toLowerCase();
}

export function bankDeeplink(
  appId: string,
  account: string,
  bin: string,
  amount: number | null,
  description: string,
  recipientName?: string,
  returnUrl?: string,
) {
  const url = new URL("https://dl.vietqr.io/pay");
  url.searchParams.set("app", appId.toLowerCase());
  // Chuẩn dl.vietqr.io/pay yêu cầu ba=<SO_TAI_KHOAN>@<MA_NGAN_HANG_VIETQR> (vd: 123456@icb)
  url.searchParams.set("ba", `${account}@${resolveBankSlug(bin)}`);
  if (amount !== null && amount > 0) {
    url.searchParams.set("am", String(amount));
  }
  url.searchParams.set("tn", description);
  if (recipientName?.trim()) {
    url.searchParams.set("bn", recipientName.trim());
  }
  if (returnUrl) {
    url.searchParams.set("url", returnUrl);
  }
  return url.href;
}

export function sepayReceiveQrUrl(
  bankCode: string,
  accountNumber: string,
  amount: number | null,
  description: string,
) {
  const url = new URL("https://qr.sepay.vn/img");
  url.searchParams.set("acc", accountNumber.trim());
  url.searchParams.set("bank", bankCode.trim());
  if (amount !== null && amount > 0) {
    url.searchParams.set("amount", String(amount));
  }
  if (description.trim()) {
    url.searchParams.set("des", description.trim());
  }
  return url.href;
}
