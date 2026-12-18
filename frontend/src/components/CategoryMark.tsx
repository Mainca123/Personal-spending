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
export function CategoryMark({ category }: { category?: Category }) {
  const id =
    category?.icon && category.icon !== "tag"
      ? category.icon
      : byName[category?.name ?? ""] || "tag";
  const Icon = Object.hasOwn(symbols, id)
    ? symbols[id as keyof typeof symbols]
    : Tag;
  return (
    <span className="pocket-symbol" data-tone={id} aria-hidden="true">
      <Icon size={20} />
    </span>
  );
}
