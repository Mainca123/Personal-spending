import { useState } from "react";

const PALETTE = [
  { bg: "#d9f0e6", fg: "#0b5c46" },
  { bg: "#dcebfa", fg: "#1e568d" },
  { bg: "#fdebd8", fg: "#9a4b15" },
  { bg: "#ebe4fb", fg: "#5c3fa6" },
  { bg: "#fbe1e8", fg: "#9c2d50" },
  { bg: "#d9f2f2", fg: "#0d6065" },
  { bg: "#e2e6fc", fg: "#37449c" },
  { bg: "#f9ecd2", fg: "#84580c" },
];

function avatarTone(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) >>> 0;
  }
  return PALETTE[h % PALETTE.length];
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Avatar({
  name,
  url,
  className = "",
  size = 40,
}: {
  name: string;
  url?: string | null;
  className?: string;
  size?: number;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = Boolean(url && failedUrl === url);
  const text = initials(name);
  const tone = avatarTone(name.trim().toLowerCase());
  const fontRatio = text.length > 1 ? 0.34 : 0.4;
  const baseStyle = {
    width: size,
    height: size,
    fontSize: Math.round(size * fontRatio),
  };

  if (url && !failed) {
    return (
      <img
        src={url}
        alt={name}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(url)}
        className={"avatar avatar-img" + (className ? " " + className : "")}
        style={baseStyle}
      />
    );
  }
  return (
    <span
      className={"avatar" + (className ? " " + className : "")}
      style={{ ...baseStyle, background: tone.bg, color: tone.fg }}
      aria-hidden="true"
    >
      {text}
    </span>
  );
}
