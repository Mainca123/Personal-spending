import {
  BookOpen,
  Car,
  Gamepad2,
  Heart,
  House,
  ShoppingBag,
  Tag,
  Utensils,
} from "lucide-react";
import type { Category } from "../lib/types";
const byName: Record<string, string> = {
  "Ăn uống": "utensils",
  "Di chuyển": "car",
  "Hóa đơn & Nhà cửa": "house",
  "Mua sắm": "shopping-bag",
  "Sức khỏe": "heart",
  "Học tập": "book",
  "Giải trí": "gamepad",
};
const symbols = {
  utensils: Utensils,
  car: Car,
  house: House,
  "shopping-bag": ShoppingBag,
  heart: Heart,
  book: BookOpen,
  gamepad: Gamepad2,
  tag: Tag,
};

function categoryColors(color?: string) {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return undefined;
  // Pastel colors work better as a fill than as a thin stroke on white.
  const rgb = parseInt(color.slice(1), 16);
  const brightness =
    0.299 * (rgb >> 16) + 0.587 * ((rgb >> 8) & 255) + 0.114 * (rgb & 255);
  return brightness > 165
    ? {
        color: "#193a34",
        backgroundColor: color,
        boxShadow: "inset 0 0 0 1px #0001",
      }
    : { color, backgroundColor: color + "20" };
}

export function CategoryMark({ category }: { category?: Category }) {
  const id =
    category?.icon && category.icon !== "tag"
      ? category.icon
      : byName[category?.name ?? ""] || "tag";
  const Icon = Object.hasOwn(symbols, id)
    ? symbols[id as keyof typeof symbols]
    : Tag;
  return (
    <span
      className="pocket-symbol"
      data-tone={id}
      style={categoryColors(category?.color)}
      aria-hidden="true"
    >
      <Icon size={20} />
    </span>
  );
}
