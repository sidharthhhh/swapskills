'use client';

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';

interface MatchFunnelData {
  requests: number;
  accepted: number;
  completed: number;
}

interface MatchFunnelChartProps {
  data: MatchFunnelData;
}

const BAR_COLORS = ['#3b82f6', '#10b981', '#6366f1'];

export default function MatchFunnelChart({ data }: MatchFunnelChartProps) {
  const chartData = [
    { stage: 'Requests', value: data.requests },
    { stage: 'Accepted', value: data.accepted },
    { stage: 'Completed', value: data.completed },
  ];

  const acceptRate =
    data.requests > 0 ? Math.round((data.accepted / data.requests) * 100) : 0;

  return (
    <div className="glass-panel rounded-xl p-5 flex flex-col h-full">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Match Conversion Funnel
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Request to completed swap flow
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60">
          Accept: {acceptRate}%
        </span>
      </div>
      <div className="h-64 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }} barSize={44}>
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              className="stroke-zinc-200 dark:stroke-zinc-800"
            />
            <XAxis
              dataKey="stage"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: '#71717a' }}
              dy={8}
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
              itemStyle={{ color: '#fafafa' }}
            />
            <Bar dataKey="value" radius={[6, 6, 0, 0]}>
              {chartData.map((entry, index) => (
                <Cell key={entry.stage} fill={BAR_COLORS[index % BAR_COLORS.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
