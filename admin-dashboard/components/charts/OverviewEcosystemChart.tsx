'use client';

import { useState } from 'react';
import {
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { cn } from '@/lib/utils';

export interface CategoryMixSlice {
  name: string;
  value: number;
}

export interface TrustBandSlice {
  band: string;
  count: number;
}

interface OverviewEcosystemChartProps {
  categories: CategoryMixSlice[];
  trustBands: TrustBandSlice[];
}

const PIE_COLORS = [
  '#6366f1',
  '#10b981',
  '#f59e0b',
  '#06b6d4',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
];

const TRUST_COLORS: Record<string, string> = {
  '90-100': '#10b981',
  '70-89': '#6366f1',
  '50-69': '#f59e0b',
  '<50': '#ef4444',
};

export default function OverviewEcosystemChart({
  categories,
  trustBands,
}: OverviewEcosystemChartProps) {
  const [mode, setMode] = useState<'categories' | 'trust'>('categories');

  const totalCategoryActivity = categories.reduce((sum, c) => sum + c.value, 0);
  const totalTrustUsers = trustBands.reduce((sum, t) => sum + t.count, 0);
  const highTrustUsers = trustBands.find((t) => t.band === '90-100')?.count ?? 0;
  const highTrustPct = totalTrustUsers > 0 ? Math.round((highTrustUsers / totalTrustUsers) * 100) : 0;

  return (
    <div className="glass-panel rounded-xl p-5 flex flex-col h-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {mode === 'categories' ? 'Skill Category Share' : 'Community Trust Health'}
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {mode === 'categories'
              ? 'Active demand & supply across categories'
              : `${highTrustPct}% of users in 90–100 high-trust tier`}
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-zinc-100 dark:bg-zinc-800/90 p-0.5 border border-zinc-200/80 dark:border-zinc-700/80">
          <button
            type="button"
            onClick={() => setMode('categories')}
            className={cn(
              'px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors',
              mode === 'categories'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            )}
          >
            Categories
          </button>
          <button
            type="button"
            onClick={() => setMode('trust')}
            className={cn(
              'px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors',
              mode === 'trust'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            )}
          >
            Trust Health
          </button>
        </div>
      </div>

      {mode === 'categories' ? (
        categories.length === 0 ? (
          <div className="h-64 flex-1 flex items-center justify-center text-xs text-zinc-500 dark:text-zinc-400">
            No category activity yet.
          </div>
        ) : (
          <div className="h-64 flex-1 grid grid-cols-1 sm:grid-cols-2 items-center gap-3">
            <div className="h-56 relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categories}
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={3}
                    dataKey="value"
                    nameKey="name"
                    stroke="none"
                  >
                    {categories.map((entry, idx) => (
                      <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#18181b',
                      border: '1px solid #27272a',
                      borderRadius: '8px',
                      color: '#fafafa',
                      fontSize: '12px',
                    }}
                    itemStyle={{ color: '#fafafa' }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                  {totalCategoryActivity}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Listings
                </span>
              </div>
            </div>

            <div className="space-y-2 pr-1">
              {categories.map((slice, idx) => {
                const pct =
                  totalCategoryActivity > 0
                    ? Math.round((slice.value / totalCategoryActivity) * 100)
                    : 0;
                return (
                  <div key={slice.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      <span className="text-zinc-700 dark:text-zinc-300 truncate">{slice.name}</span>
                    </div>
                    <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                      {slice.value} ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : (
        <div className="h-64 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={trustBands}
              margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              barSize={40}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                className="stroke-zinc-200 dark:stroke-zinc-800"
              />
              <XAxis
                dataKey="band"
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
              <Bar dataKey="count" name="Users" radius={[6, 6, 0, 0]}>
                {trustBands.map((entry) => (
                  <Cell
                    key={entry.band}
                    fill={TRUST_COLORS[entry.band] ?? '#6366f1'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
