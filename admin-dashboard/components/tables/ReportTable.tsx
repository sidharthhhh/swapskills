'use client';

import { cn } from '@/lib/utils';

export interface Report {
  id: number;
  reporter_username: string;
  reported_username: string;
  target_type?: string;
  target_id?: number;
  target_preview?: string | null;
  reason: string;
  detail?: string | null;
  status: 'open' | 'in_review' | 'resolved' | 'dismissed' | 'pending' | 'reviewed';
  created_at: string;
}

interface ReportTableProps {
  reports: Report[];
  onResolve: (report: Report) => void;
  isLoading?: boolean;
}

const STATUS_STYLES: Record<string, string> = {
  open: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  in_review: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  reviewed: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  resolved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  dismissed: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
};

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      {Array.from({ length: 6 }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <div className="h-4 bg-zinc-200 dark:bg-zinc-800 rounded w-3/4" />
        </td>
      ))}
    </tr>
  );
}

export default function ReportTable({ reports, onResolve, isLoading }: ReportTableProps) {
  if (isLoading) {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              <th className="px-4 py-3 text-left font-semibold">Target</th>
              <th className="px-4 py-3 text-left font-semibold">Involved Users</th>
              <th className="px-4 py-3 text-left font-semibold">Reason</th>
              <th className="px-4 py-3 text-left font-semibold">Filed Date</th>
              <th className="px-4 py-3 text-left font-semibold">Status</th>
              <th className="px-4 py-3 text-left font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 5 }).map((_, i) => (
              <SkeletonRow key={i} />
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (reports.length === 0) {
    return (
      <div className="text-center py-12 text-sm text-zinc-500 dark:text-zinc-400">
        No reports found.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px] tabular-nums">
        <thead>
          <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400 bg-zinc-50/70 dark:bg-zinc-900/60">
            <th className="px-4 py-3 text-left font-semibold">Target</th>
            <th className="px-4 py-3 text-left font-semibold">Involved Users</th>
            <th className="px-4 py-3 text-left font-semibold">Reason</th>
            <th className="px-4 py-3 text-left font-semibold">Filed Date</th>
            <th className="px-4 py-3 text-left font-semibold">Status</th>
            <th className="px-4 py-3 text-left font-semibold">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/80">
          {reports.map((report) => {
            const isClosed = report.status === 'resolved' || report.status === 'dismissed';
            const targetLabel = (report.target_type || 'user').replace(/^\w/, (c) => c.toUpperCase());

            return (
              <tr
                key={report.id}
                className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
              >
                <td className="px-4 py-3 text-zinc-900 dark:text-zinc-100 font-medium capitalize">
                  {targetLabel} #{report.target_id ?? report.id}
                </td>
                <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                  <span className="font-medium">{report.reporter_username}</span>
                  <span className="text-zinc-400 mx-1.5">→</span>
                  <span className="font-medium">{report.reported_username}</span>
                </td>
                <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400 max-w-[240px]">
                  <span className="capitalize font-medium text-zinc-800 dark:text-zinc-200">
                    {report.reason}
                  </span>
                  {(report.detail || report.target_preview) && (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {report.detail || report.target_preview}
                    </p>
                  )}
                </td>
                <td className="px-4 py-3 text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                  {new Date(report.created_at).toLocaleDateString()}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={cn(
                      'px-2 py-0.5 text-xs font-medium rounded-md capitalize',
                      STATUS_STYLES[report.status] || STATUS_STYLES.open
                    )}
                  >
                    {report.status.replace('_', ' ')}
                  </span>
                </td>
                <td className="px-4 py-3">
                  {!isClosed ? (
                    <button
                      onClick={() => onResolve(report)}
                      className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      Resolve
                    </button>
                  ) : (
                    <span className="text-xs text-zinc-400">Closed</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
