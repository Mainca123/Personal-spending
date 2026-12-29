import {
  Baby,
  BookOpen,
  Briefcase,
  Bus,
  Car,
  Coffee,
  Dumbbell,
  Film,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  Heart,
  House,
  Music,
  PawPrint,
  PiggyBank,
  Pill,
  Plane,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Tag,
  Utensils,
  Wallet,
  Wifi,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { Category } from "../lib/types";

export interface CategoryIconDef {
  id: string;
  label: string;
  Icon: LucideIcon;
}

export const CATEGORY_ICONS: CategoryIconDef[] = [
  { id: "tag", label: "Thẻ", Icon: Tag },
  { id: "utensils", label: "Ăn uống", Icon: Utensils },
  { id: "coffee", label: "Cà phê", Icon: Coffee },
  { id: "shopping-cart", label: "Đi chợ", Icon: ShoppingCart },
  { id: "shopping-bag", label: "Mua sắm", Icon: ShoppingBag },
  { id: "car", label: "Di chuyển", Icon: Car },
  { id: "fuel", label: "Xăng xe", Icon: Fuel },
  { id: "bus", label: "Xe buýt", Icon: Bus },
  { id: "house", label: "Nhà cửa", Icon: House },
  { id: "zap", label: "Điện nước", Icon: Zap },
  { id: "wifi", label: "Internet", Icon: Wifi },
  { id: "heart", label: "Sức khỏe", Icon: Heart },
  { id: "pill", label: "Thuốc men", Icon: Pill },
  { id: "book", label: "Học tập", Icon: BookOpen },
  { id: "graduation-cap", label: "Giáo dục", Icon: GraduationCap },
  { id: "gamepad", label: "Giải trí", Icon: Gamepad2 },
  { id: "film", label: "Xem phim", Icon: Film },
  { id: "music", label: "Âm nhạc", Icon: Music },
  { id: "plane", label: "Du lịch", Icon: Plane },
  { id: "piggy-bank", label: "Tiết kiệm", Icon: PiggyBank },
  { id: "wallet", label: "Tài chính", Icon: Wallet },
  { id: "gift", label: "Quà tặng", Icon: Gift },
  { id: "shirt", label: "Quần áo", Icon: Shirt },
  { id: "sparkles", label: "Làm đẹp", Icon: Sparkles },
  { id: "dumbbell", label: "Thể thao", Icon: Dumbbell },
  { id: "paw-print", label: "Thú cưng", Icon: PawPrint },
  { id: "baby", label: "Gia đình", Icon: Baby },
  { id: "wrench", label: "Sửa chữa", Icon: Wrench },
  { id: "briefcase", label: "Công việc", Icon: Briefcase },
  { id: "smartphone", label: "Công nghệ", Icon: Smartphone },
];

const iconMap = new Map<string, CategoryIconDef>(
  CATEGORY_ICONS.map((def) => [def.id, def]),
);

const byName: Record<string, string> = {
  "Ăn uống": "utensils",
  "Di chuyển": "car",
  "Hóa đơn & Nhà cửa": "house",
  "Mua sắm": "shopping-bag",
  "Sức khỏe": "heart",
  "Học tập": "book",
  "Giải trí": "gamepad",
  "Tiết kiệm": "piggy-bank",
};

export function resolveCategoryIconId(category?: {
  icon?: string;
  name?: string;
}): string {
  if (category?.icon && category.icon !== "tag" && iconMap.has(category.icon)) {
    return category.icon;
  }
  return byName[category?.name ?? ""] || category?.icon || "tag";
}

export function getCategoryIconDef(id?: string): CategoryIconDef {
  return iconMap.get(id ?? "") ?? CATEGORY_ICONS[0];
}

export function categoryColors(color?: string) {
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

export function CategoryIconBadge({
  icon,
  color,
  size = "md",
}: {
  icon?: string;
  color?: string;
  size?: "sm" | "md";
}) {
  const def = getCategoryIconDef(icon);
  const Icon = def.Icon;
  return (
    <span
      className={size === "sm" ? "pocket-symbol sm" : "pocket-symbol"}
      data-tone={def.id}
      style={categoryColors(color)}
      aria-hidden="true"
    >
      <Icon size={size === "sm" ? 15 : 20} />
    </span>
  );
}

export function CategoryMark({
  category,
  size = "md",
}: {
  category?: Category;
  size?: "sm" | "md";
}) {
  const id = resolveCategoryIconId(category);
  return <CategoryIconBadge icon={id} color={category?.color} size={size} />;
}
