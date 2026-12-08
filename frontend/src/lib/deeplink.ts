export function bankDeeplink(
  appId: string,
  account: string,
  bin: string,
  amount: number | null,
  description: string,
) {
  const url = new URL("https://dl.vietqr.io/pay");
  url.searchParams.set("app", appId);
  url.searchParams.set("ba", account + "@" + bin);
  if (amount !== null) url.searchParams.set("am", String(amount));
  url.searchParams.set("tn", description);
  return url.href;
}
