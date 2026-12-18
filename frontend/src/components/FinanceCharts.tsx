import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { money } from "../lib/format";
import type { Overview } from "../lib/types";
import { Empty } from "./ui";
export function DailyChart({ stats }: { stats: Overview }) {
  return (
    <>
      <h2>Chi tiêu theo ngày</h2>
      {stats.dailyTrend.some((d) => d.total > 0) ? (
        <ResponsiveContainer width="100%" height={195} minWidth={0}>
          <AreaChart
            data={stats.dailyTrend}
            margin={{ left: 0, right: 12, top: 12 }}
          >
            <CartesianGrid
              vertical={false}
              strokeDasharray="4 4"
              stroke="#e5ebe6"
            />
            <XAxis
              dataKey="date"
              tickFormatter={(v) => v.slice(-2)}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              width={52}
              tickFormatter={(v) =>
                Intl.NumberFormat("vi", { notation: "compact" }).format(v)
              }
              axisLine={false}
              tickLine={false}
            />
            <Tooltip formatter={(v) => money(Number(v))} />
            <Area
              dataKey="total"
              name="Tổng chi"
              type="monotone"
              stroke="#187065"
              fill="#cceddd"
              strokeWidth={3}
            />
          </AreaChart>
        </ResponsiveContainer>
      ) : (
        <Empty>Chưa có khoản chi trong tháng.</Empty>
      )}
    </>
  );
}
export default function FinanceCharts({ stats }: { stats: Overview }) {
  return (
    <>
      <DailyChart stats={stats} />
      <h3>Phân bổ theo danh mục</h3>
      {stats.byCategory.length > 0 ? (
        <div className="distribution">
          <ResponsiveContainer width="40%" height={145} minWidth={0}>
            <PieChart>
              <Pie
                data={stats.byCategory}
                dataKey="total"
                nameKey="categoryName"
                innerRadius="55%"
                outerRadius="88%"
              >
                {stats.byCategory.map((c) => (
                  <Cell key={c.categoryName} fill={c.color} />
                ))}
              </Pie>
              <Tooltip formatter={(v) => money(Number(v))} />
            </PieChart>
          </ResponsiveContainer>
          <ul>
            {stats.byCategory.map((c) => (
              <li key={c.categoryName}>
                <i style={{ background: c.color }} />
                {c.categoryName} <b>{money(c.total)}</b>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <Empty>Chưa có dữ liệu phân bổ.</Empty>
      )}
    </>
  );
}
