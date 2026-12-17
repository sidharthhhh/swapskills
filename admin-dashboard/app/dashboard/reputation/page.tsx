'use client';

import { useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { TrendingUp, AlertTriangle, Clock, Ghost, SlidersHorizontal, X } from 'lucide-react';
import api from '@/lib/api';
import type { TrustDistData } from '@/components/charts/TrustDistChart';
import { cn } from '@/lib/utils';

const TrustDistChart = dynamic(() => import('@/components/charts/TrustDistChart'), {
  ssr: false,
  loading: () => (
    <div className="h-[280px] animate-pulse bg-zinc-100 dark:bg-zinc-800/60 rounded-xl" />
  ),
});

interface ReputationStats {
  average_trust_score: number;
  users_below_50: number;
  users_in_cooldown: number;
  ghost_events_this_week: number;
}

interface ReputationUserRow {
  id: string;
  username: string;
  trust_score: number;
  ghost_events: number;
  no_shows: number;
  status: string;
}

interface ReputationData {
  stats: ReputationStats;
  outliers: ReputationUserRow[];
  allUsers: ReputationUserRow[];
  trust_distribution: TrustDistData[];
}

const STATUS_STYLES: Record<string, string> = {
  active: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  cooldown: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  suspended: 'bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300',
  banned: 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300',
};

function StatCard({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: React.ElementType;
  label: string;
  value: string | number;
  color: string;
}) {
  return (
    <div className="glass-panel rounded-xl p-4">
      <div className="flex items-center gap-3">
        <div className={cn('p-2 rounded-lg', color)}>
          <Icon className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">{label}</p>
          <p className="text-xl font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
            {value}
          </p>
        </div>
      </div>
    </div>
  );
}

function SkeletonStats() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="glass-panel rounded-xl p-4 animate-pulse">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-zinc-200 dark:bg-zinc-800 rounded-lg" />
            <div>
              <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-20 mb-1" />
              <div className="h-6 bg-zinc-200 dark:bg-zinc-800 rounded w-12" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function ReputationPage() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const [viewMode, setViewMode] = useState<'outliers' | 'all'>('all');
  const [adjustTarget, setAdjustTarget] = useState<ReputationUserRow | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('5');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustError, setAdjustError] = useState('');

  const { data, isLoading } = useQuery<ReputationData>({
    queryKey: ['admin', 'reputation', 'outliers'],
    queryFn: async () => {
      const token = session?.user.accessToken;
      const [outliersRes, usersRes] = await Promise.all([
        api.get('/api/v1/admin/reputation/outliers', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        api.get('/api/v1/admin/users', {
          headers: { Authorization: `Bearer ${token}` },
          params: { page: 1, limit: 100 },
        }),
      ]);

      const rawOutliers = outliersRes.data.data ?? [];
      const rawUsers = usersRes.data.data?.users ?? [];

      const trustScores = rawUsers.map((u: any) => Number(u.trust_score) || 0);
      const avgScore =
        trustScores.length > 0
          ? Math.round(trustScores.reduce((a: number, b: number) => a + b, 0) / trustScores.length)
          : 0;
      const below50 = rawUsers.filter((u: any) => Number(u.trust_score) < 50).length;
      const inCooldown = rawUsers.filter((u: any) => u.status === 'cooldown').length;
      const ghostCount = rawOutliers.reduce(
        (sum: number, u: any) => sum + (Number(u.ghost_count) || 0),
        0
      );

      const outlierMap = new Map<string, any>(
        rawOutliers.map((o: any) => [o.id?.toString() ?? o.uid ?? '', o])
      );

      const outliers: ReputationUserRow[] = rawOutliers.map((u: any) => ({
        id: u.id?.toString() ?? u.uid ?? '',
        username: u.username ?? '',
        trust_score: Number(u.trust_score) || 0,
        ghost_events: Number(u.ghost_count) || 0,
        no_shows: Number(u.no_shows) || 0,
        status: u.status ?? 'active',
      }));

      const allUsers: ReputationUserRow[] = [...rawUsers]
        .sort((a: any, b: any) => (Number(a.trust_score) || 0) - (Number(b.trust_score) || 0))
        .map((u: any) => {
          const id = u.id?.toString() ?? u.uid ?? '';
          const match = outlierMap.get(id);
          return {
            id,
            username: u.username ?? '',
            trust_score: Number(u.trust_score) || 0,
            ghost_events: Number(match?.ghost_count) || 0,
            no_shows: Number(match?.no_shows) || 0,
            status: u.status ?? 'active',
          };
        });

      const bands = [
        { range: '0-20', min: 0, max: 20 },
        { range: '20-40', min: 20, max: 40 },
        { range: '40-60', min: 40, max: 60 },
        { range: '60-80', min: 60, max: 80 },
        { range: '80-100', min: 80, max: 101 },
      ];
      const trust_distribution: TrustDistData[] = bands.map((band) => ({
        band: band.range,
        count: rawUsers.filter((u: any) => {
          const score = Number(u.trust_score) || 0;
          return score >= band.min && score < band.max;
        }).length,
      }));

      return {
        stats: {
          average_trust_score: avgScore,
          users_below_50: below50,
          users_in_cooldown: inCooldown,
          ghost_events_this_week: ghostCount,
        },
        outliers,
        allUsers,
        trust_distribution,
      };
    },
    enabled: !!session?.user?.accessToken,
  });

  const adjustMutation = useMutation({
    mutationFn: async () => {
      if (!adjustTarget) return;
      const deltaNum = parseInt(adjustDelta, 10);
      if (isNaN(deltaNum) || deltaNum === 0) {
        throw new Error('Delta must be a non-zero integer between -100 and 100');
      }
      if (!adjustReason.trim()) {
        throw new Error('Reason is required');
      }
      await api.post(
        '/api/v1/admin/reputation/adjust',
        {
          userId: Number(adjustTarget.id),
          delta: deltaNum,
          reason: adjustReason.trim(),
        },
        { headers: { Authorization: `Bearer ${session?.user.accessToken}` } }
      );
    },
    onSuccess: () => {
      setAdjustError('');
      setAdjustReason('');
      setAdjustTarget(null);
      queryClient.invalidateQueries({ queryKey: ['admin', 'reputation'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] });
    },
    onError: (err: any) => {
      setAdjustError(
        err?.response?.data?.error?.message || err?.message || 'Failed to adjust score'
      );
    },
  });

  const stats = data?.stats;
  const displayedRows = viewMode === 'outliers' ? data?.outliers ?? [] : data?.allUsers ?? [];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <TrendingUp className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          <div>
            <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
              Reputation & Trust
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Inspect score distribution, flag outliers, and issue manual adjustments
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-200 dark:border-zinc-800">
          <button
            onClick={() => setViewMode('all')}
            className={cn(
              'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
              viewMode === 'all'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400'
            )}
          >
            All Users ({data?.allUsers.length ?? 0})
          </button>
          <button
            onClick={() => setViewMode('outliers')}
            className={cn(
              'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
              viewMode === 'outliers'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400'
            )}
          >
            Outliers ({data?.outliers.length ?? 0})
          </button>
        </div>
      </div>

      {/* Stats Row */}
      {isLoading ? (
        <SkeletonStats />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <StatCard
            icon={TrendingUp}
            label="Average Trust Score"
            value={stats?.average_trust_score ?? 0}
            color="bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400"
          />
          <StatCard
            icon={AlertTriangle}
            label="Users Below 50"
            value={stats?.users_below_50 ?? 0}
            color="bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400"
          />
          <StatCard
            icon={Clock}
            label="Users in Cooldown"
            value={stats?.users_in_cooldown ?? 0}
            color="bg-orange-100 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400"
          />
          <StatCard
            icon={Ghost}
            label="Ghost Penalties"
            value={stats?.ghost_events_this_week ?? 0}
            color="bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400"
          />
        </div>
      )}

      {/* Trust Distribution Chart */}
      <div className="glass-panel rounded-xl p-5 mb-6">
        <h2 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 mb-4">
          Trust Score Distribution
        </h2>
        <TrustDistChart data={data?.trust_distribution ?? []} isLoading={isLoading} />
      </div>

      {/* Users / Outliers Table */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-200/80 dark:border-zinc-800">
          <h2 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            {viewMode === 'outliers' ? 'At-Risk Outlier Users' : 'User Reputation Ledger'}
          </h2>
        </div>
        <div className="overflow-x-auto">
          {isLoading ? (
            <div className="p-6">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="animate-pulse flex gap-4 mb-3">
                  {Array.from({ length: 6 }).map((_, j) => (
                    <div key={j} className="h-4 bg-zinc-200 dark:bg-zinc-800 rounded flex-1" />
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <table className="w-full text-[13px] tabular-nums">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400 bg-zinc-50/70 dark:bg-zinc-900/60">
                  <th className="px-4 py-3 text-left font-semibold">Username</th>
                  <th className="px-4 py-3 text-left font-semibold">Trust Score</th>
                  <th className="px-4 py-3 text-left font-semibold">Ghost Events</th>
                  <th className="px-4 py-3 text-left font-semibold">No-Shows</th>
                  <th className="px-4 py-3 text-left font-semibold">Status</th>
                  <th className="px-4 py-3 text-left font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/80">
                {displayedRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-zinc-500 dark:text-zinc-400">
                      {viewMode === 'outliers'
                        ? 'No at-risk outlier users right now.'
                        : 'No users found.'}
                    </td>
                  </tr>
                ) : (
                  displayedRows.map((user) => (
                    <tr
                      key={user.id}
                      className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                    >
                      <td className="px-4 py-3 text-zinc-900 dark:text-zinc-100 font-medium">
                        {user.username}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            'font-semibold font-mono',
                            user.trust_score < 40
                              ? 'text-red-600 dark:text-red-400'
                              : user.trust_score < 70
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          )}
                        >
                          {user.trust_score}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                        {user.ghost_events}
                      </td>
                      <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                        {user.no_shows}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            'px-2 py-0.5 text-xs font-medium rounded-md capitalize',
                            STATUS_STYLES[user.status] || STATUS_STYLES.active
                          )}
                        >
                          {user.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 flex items-center gap-3">
                        <button
                          onClick={() => {
                            setAdjustTarget(user);
                            setAdjustError('');
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          Adjust
                        </button>
                        <Link
                          href={`/dashboard/users/${user.id}`}
                          className="text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:underline"
                        >
                          Profile
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Adjust Trust Score Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Adjust Trust Score — {adjustTarget.username}
              </h3>
              <button
                onClick={() => setAdjustTarget(null)}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {adjustError && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {adjustError}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Score Delta (-100 to +100)
                </label>
                <input
                  type="number"
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-zinc-200 dark:border-zinc-700 rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  placeholder="e.g. -10 or 5"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Reason (logged to Audit Log & user notifications)
                </label>
                <input
                  type="text"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-zinc-200 dark:border-zinc-700 rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  placeholder="e.g. Helpful community contributions"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={adjustMutation.isPending}
                  onClick={() => adjustMutation.mutate()}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
                >
                  {adjustMutation.isPending ? 'Applying...' : 'Apply Adjustment'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
