import { useState } from "react";
import { Landmark } from "lucide-react";
import { bankNames, missingLogos } from "../lib/bankNames";

export function BankLogo({ bin, size = 32 }: { bin: string; size?: number }) {
  const [failed, setFailed] = useState("");
  if (!bankNames[bin] || missingLogos.has(bin) || failed === bin)
    return <Landmark size={size} aria-hidden="true" />;
  return (
    <img
      alt=""
      width={size}
      height={size}
      className="shrink-0 rounded-full"
      src={"/banks/" + bin + ".png"}
      onError={() => setFailed(bin)}
    />
  );
}
