'use client';

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';

export interface SkillBalanceItem {
  name: string;
  category: string;
  supply: number;
  demand: number;
  active_matches?: number;
}

interface OverviewSkillBalanceChartProps {
  data: SkillBalanceItem[];
}

export default function OverviewSkillBalanceChart({ data }: OverviewSkillBalanceChartProps) {
  const chartData = data.slice(0, 7);
  const totalSupply = data.reduce((sum, item) => sum + item.supply, 0);
  const totalDemand = data.reduce((sum, item) => sum + item.demand, 0);

  return (
    <div className="glass-panel rounded-xl p-5 flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Skill Supply vs. Demand
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Live teacher availability vs. learner interest
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums">
          <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60">
            {totalSupply} Teach
          </span>
          <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60">
            {totalDemand} Learn
          </span>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="h-64 flex-1 flex items-center justify-center text-xs text-zinc-500 dark:text-zinc-400">
          No active skill supply or demand recorded yet.
        </div>
      ) : (
        <div className="h-64 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              barGap={4}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                className="stroke-zinc-200 dark:stroke-zinc-800"
              />
              <XAxis
                dataKey="name"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#71717a' }}
                dy={8}
                interval={0}
                tickFormatter={(v: string) => (v.length > 10 ? `${v.slice(0, 9)}…` : v)}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#71717a' }}
              />
              <Tooltip
                cursor={{ fill: 'rgba(113, 113, 122, 0.08)' }}
                contentStyle={{
                  backgroundColor: '#18181b',
                  border: '1px solid #27272a',
                  borderRadius: '8px',
                  color: '#fafafa',
                  fontSize: '12px',
                  fontWeight: 500,
                }}
              />
              <Legend
                iconType="circle"
                iconSize={8}
                wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }}
              />
              <Bar
                dataKey="supply"
                name="Teachers (Supply)"
                fill="#10b981"
                radius={[5, 5, 0, 0]}
                maxBarSize={24}
              />
              <Bar
                dataKey="demand"
                name="Learners (Demand)"
                fill="#f59e0b"
                radius={[5, 5, 0, 0]}
                maxBarSize={24}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
