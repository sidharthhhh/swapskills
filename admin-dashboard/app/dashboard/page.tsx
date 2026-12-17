'use client';

import { memo, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import {
  Users,
  Handshake,
  CheckCircle,
  AlertTriangle,
  TrendingUp,
  ArrowUpRight,
  RefreshCw,
} from 'lucide-react';
import api from '@/lib/api';
import { cn } from '@/lib/utils';

interface OverviewStats {
  dau: number;
  totalUsers: number;
  newUsersThisWeek: number;
  activeMatches: number;
  newMatchesToday: number;
  completedExchanges: number;
  completedToday: number;
  openReports: number;
  dauSeries: DauDataPoint[];
  trustDistribution: { band: string; count: number }[];
  matchFunnel: MatchFunnelData;
}

interface DauDataPoint {
  date: string;
  count: number;
}

interface MatchFunnelData {
  requests: number;
  accepted: number;
  completed: number;
}

interface RecentSignup {
  id: string;
  anonymous_username: string;
  trust_score: number;
  created_at: string;
}

interface TrendingSkill {
  id: number;
  name: string;
  category: string;
  supply: number;
  demand: number;
  active_matches: number;
  user_count: number;
}

function ChartSkeleton() {
  return (
    <div className="glass-panel rounded-xl p-5 animate-pulse">
      <div className="h-4 bg-zinc-200 dark:bg-zinc-800 rounded w-1/3 mb-2" />
      <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-1/4 mb-5" />
      <div className="h-64 bg-zinc-100 dark:bg-zinc-800/60 rounded-lg" />
    </div>
  );
}

const MetricCardSkeleton = (
  <div className="glass-panel rounded-xl p-5 animate-pulse">
    <div className="h-3.5 bg-zinc-200 dark:bg-zinc-800 rounded w-1/2 mb-3" />
    <div className="h-7 bg-zinc-200 dark:bg-zinc-800 rounded w-1/3 mb-2" />
    <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-2/3" />
  </div>
);

const TableSkeleton = (
  <div className="glass-panel rounded-xl p-5 animate-pulse">
    <div className="h-4 bg-zinc-200 dark:bg-zinc-800 rounded w-1/3 mb-4" />
    {Array.from({ length: 5 }).map((_, i) => (
      <div key={i} className="h-9 bg-zinc-100 dark:bg-zinc-800/60 rounded-lg mb-2" />
    ))}
  </div>
);

// Code-split heavy Recharts bundles out of the initial overview chunk
const DauChart = dynamic(() => import('@/components/charts/DauChart'), {
  ssr: false,
  loading: () => <ChartSkeleton />,
});

const MatchFunnelChart = dynamic(() => import('@/components/charts/MatchFunnelChart'), {
  ssr: false,
  loading: () => <ChartSkeleton />,
});

const OverviewSkillBalanceChart = dynamic(
  () => import('@/components/charts/OverviewSkillBalanceChart'),
  {
    ssr: false,
    loading: () => <ChartSkeleton />,
  }
);

const OverviewEcosystemChart = dynamic(
  () => import('@/components/charts/OverviewEcosystemChart'),
  {
    ssr: false,
    loading: () => <ChartSkeleton />,
  }
);

const MetricCard = memo(function MetricCard({
  label,
  value,
  change,
  icon: Icon,
  accentClass,
  iconBgClass,
  href,
  highlightWarning,
}: {
  label: string;
  value: number;
  change: string;
  icon: React.ElementType;
  accentClass: string;
  iconBgClass: string;
  href: string;
  highlightWarning?: boolean;
}) {
  return (
    <Link
      href={href}
      className="glass-panel rounded-xl p-5 group block focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
    >
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
          {label}
        </span>
        <div className={cn('p-2 rounded-lg', iconBgClass)}>
          <Icon className={cn('w-4 h-4', accentClass)} />
        </div>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight tabular-nums">
          {value.toLocaleString()}
        </p>
        <ArrowUpRight className="w-3.5 h-3.5 text-zinc-300 dark:text-zinc-600 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 transition-colors" />
      </div>
      <p
        className={cn(
          'text-xs mt-1.5 tabular-nums',
          highlightWarning
            ? 'text-red-600 dark:text-red-400 font-medium'
            : 'text-zinc-500 dark:text-zinc-400'
        )}
      >
        {change}
      </p>
    </Link>
  );
});

export default function DashboardOverviewPage() {
  const { data: session } = useSession();
  const token = session?.user?.accessToken;
  const queryClient = useQueryClient();

  const {
    data: stats,
    isLoading: statsLoading,
    isFetching: statsFetching,
    isError: statsError,
    error: statsErrorObj,
  } = useQuery<OverviewStats>({
    queryKey: ['admin', 'overview'],
    queryFn: async () => {
      const res = await api.get('/api/v1/admin/dashboard/stats', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = res.data.data;
      return {
        dau: d.dau ?? 0,
        totalUsers: d.total_users ?? 0,
        newUsersThisWeek: d.new_users_this_week ?? 0,
        activeMatches: d.active_matches ?? 0,
        newMatchesToday: d.new_matches_today ?? 0,
        completedExchanges: d.completed_exchanges ?? 0,
        completedToday: d.completed_today ?? 0,
        openReports: d.open_reports ?? 0,
        dauSeries: d.dau_series ?? [],
        trustDistribution: d.trust_distribution ?? [],
        matchFunnel: d.match_funnel ?? {
          requests: 0,
          accepted: d.active_matches ?? 0,
          completed: d.completed_exchanges ?? 0,
        },
      };
    },
    enabled: !!token,
  });

  const { data: recentSignups, isLoading: signupsLoading } = useQuery<RecentSignup[]>({
    queryKey: ['admin', 'recent-signups'],
    queryFn: async () => {
      const res = await api.get('/api/v1/admin/users', {
        headers: { Authorization: `Bearer ${token}` },
        params: { page: 1, limit: 8 },
      });
      return (res.data.data.users ?? []).map((u: any) => ({
        id: u.id?.toString() ?? u.uid,
        anonymous_username: u.username,
        trust_score: u.trust_score,
        created_at: u.created_at,
      }));
    },
    enabled: !!token,
  });

  const { data: trendingSkills, isLoading: skillsLoading } = useQuery<TrendingSkill[]>({
    queryKey: ['admin', 'trending-skills'],
    queryFn: async () => {
      const res = await api.get('/api/v1/admin/skills/trending', {
        headers: { Authorization: `Bearer ${token}` },
      });
      return (res.data.data ?? []).map((s: any) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        supply: s.supply ?? 0,
        demand: s.demand ?? 0,
        active_matches: s.active_matches ?? 0,
        user_count: (s.supply ?? 0) + (s.demand ?? 0),
      }));
    },
    enabled: !!token,
  });

  const dauData = useMemo<DauDataPoint[]>(() => {
    if (stats?.dauSeries && stats.dauSeries.length > 0) {
      return stats.dauSeries;
    }
    return [{ date: new Date().toISOString().split('T')[0], count: stats?.dau ?? 0 }];
  }, [stats]);

  const funnelData = useMemo<MatchFunnelData>(
    () =>
      stats?.matchFunnel ?? {
        requests: 0,
        accepted: stats?.activeMatches ?? 0,
        completed: stats?.completedExchanges ?? 0,
      },
    [stats]
  );

  const categoryMix = useMemo(() => {
    const totals = new Map<string, number>();
    for (const s of trendingSkills ?? []) {
      const cat = s.category || 'Other';
      totals.set(cat, (totals.get(cat) ?? 0) + s.user_count);
    }
    return Array.from(totals.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [trendingSkills]);

  const trustBands = useMemo(
    () =>
      stats?.trustDistribution?.length
        ? stats.trustDistribution
        : [
            { band: '90-100', count: 0 },
            { band: '70-89', count: 0 },
            { band: '50-69', count: 0 },
            { band: '<50', count: 0 },
          ],
    [stats]
  );

  const metricCards = useMemo(
    () => [
      {
        label: 'Total Users',
        value: stats?.totalUsers ?? 0,
        change: `+${stats?.newUsersThisWeek ?? 0} this week`,
        icon: Users,
        accentClass: 'text-indigo-600 dark:text-indigo-400',
        iconBgClass: 'bg-indigo-50 dark:bg-indigo-950/60',
        href: '/dashboard/users',
      },
      {
        label: 'Active Matches',
        value: stats?.activeMatches ?? 0,
        change: `+${stats?.newMatchesToday ?? 0} today`,
        icon: Handshake,
        accentClass: 'text-emerald-600 dark:text-emerald-400',
        iconBgClass: 'bg-emerald-50 dark:bg-emerald-950/60',
        href: '/dashboard/matches',
      },
      {
        label: 'Completed Exchanges',
        value: stats?.completedExchanges ?? 0,
        change: `+${stats?.completedToday ?? 0} today`,
        icon: CheckCircle,
        accentClass: 'text-violet-600 dark:text-violet-400',
        iconBgClass: 'bg-violet-50 dark:bg-violet-950/60',
        href: '/dashboard/matches',
      },
      {
        label: 'Open Reports',
        value: stats?.openReports ?? 0,
        change: (stats?.openReports ?? 0) > 0 ? 'Needs review' : 'All clear',
        icon: AlertTriangle,
        accentClass:
          (stats?.openReports ?? 0) > 0
            ? 'text-red-600 dark:text-red-400'
            : 'text-zinc-500 dark:text-zinc-400',
        iconBgClass:
          (stats?.openReports ?? 0) > 0
            ? 'bg-red-50 dark:bg-red-950/60'
            : 'bg-zinc-100 dark:bg-zinc-800',
        href: '/dashboard/reports',
        highlightWarning: (stats?.openReports ?? 0) > 0,
      },
    ],
    [stats]
  );

  const handleRefreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['admin'] });
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
            Platform Overview
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Live growth, swap conversion, and trust telemetry
          </p>
        </div>

        <button
          onClick={handleRefreshAll}
          disabled={statsFetching}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-60"
        >
          <RefreshCw className={cn('w-3.5 h-3.5', statsFetching && 'animate-spin')} />
          <span>Refresh</span>
        </button>
      </div>

      {statsError && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
          <span>
            Unable to load platform stats:{' '}
            {(statsErrorObj as any)?.response?.data?.error?.message ||
              (statsErrorObj as Error)?.message ||
              'Backend API unreachable'}
          </span>
          <button
            onClick={handleRefreshAll}
            className="px-2.5 py-1 rounded-md bg-red-100 dark:bg-red-900/50 font-medium hover:bg-red-200 dark:hover:bg-red-900 transition-colors shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statsLoading
          ? Array.from({ length: 4 }).map((_, i) => <div key={i}>{MetricCardSkeleton}</div>)
          : metricCards.map((card) => <MetricCard key={card.label} {...card} />)}
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {statsLoading ? <ChartSkeleton /> : <DauChart data={dauData} />}
        {statsLoading ? <ChartSkeleton /> : <MatchFunnelChart data={funnelData} />}
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {skillsLoading ? (
          <ChartSkeleton />
        ) : (
          <OverviewSkillBalanceChart data={trendingSkills ?? []} />
        )}
        {statsLoading || skillsLoading ? (
          <ChartSkeleton />
        ) : (
          <OverviewEcosystemChart categories={categoryMix} trustBands={trustBands} />
        )}
      </div>

      {/* Tables Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent Signups */}
        {signupsLoading ? (
          TableSkeleton
        ) : (
          <div className="glass-panel rounded-xl p-5 flex flex-col h-full">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-500" /> Recent Signups
              </h3>
              <Link
                href="/dashboard/users"
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                View all
              </Link>
            </div>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {(recentSignups ?? []).map((user) => (
                <Link
                  key={user.id}
                  href={`/dashboard/users/${user.id}`}
                  className="flex items-center justify-between py-2.5 px-2 -mx-2 rounded-lg hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors cv-auto"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-zinc-900 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-white font-semibold text-xs shrink-0">
                      {user.anonymous_username.substring(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {user.anonymous_username}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {new Date(user.created_at).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-md">
                    {user.trust_score}
                  </span>
                </Link>
              ))}
              {(recentSignups ?? []).length === 0 && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center py-6">
                  No recent signups
                </p>
              )}
            </div>
          </div>
        )}

        {/* Trending Skills */}
        {skillsLoading ? (
          TableSkeleton
        ) : (
          <div className="glass-panel rounded-xl p-5 flex flex-col h-full">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-500" /> Trending Skills
              </h3>
              <Link
                href="/dashboard/skills"
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Manage catalog
              </Link>
            </div>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {(trendingSkills ?? []).map((skill, index) => (
                <div
                  key={skill.id}
                  className="flex items-center justify-between py-2.5 px-2 -mx-2 rounded-lg hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors cv-auto"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex items-center justify-center w-6 h-6 rounded-md bg-zinc-100 dark:bg-zinc-800 text-[11px] font-mono font-semibold text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {skill.name}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {skill.category}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded-md">
                    {skill.user_count} users
                  </span>
                </div>
              ))}
              {(trendingSkills ?? []).length === 0 && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center py-6">
                  No trending skills
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
