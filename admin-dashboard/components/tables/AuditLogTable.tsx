'use client';

export interface AuditLogEntry {
  id: number;
  admin_id: number;
  admin_username: string;
  action: string;
  target_type: string;
  target_id: number;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

interface AuditLogTableProps {
  entries: AuditLogEntry[];
  isLoading?: boolean;
}

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      {Array.from({ length: 6 }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4" />
        </td>
      ))}
    </tr>
  );
}

export default function AuditLogTable({ entries, isLoading }: AuditLogTableProps) {
  if (isLoading) {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 dark:border-gray-700">
              <th className="px-4 py-3 text-left font-medium text-gray-500 dark:text-gray-400">Timestamp</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500 dark:text-gray-400">Admin</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500 dark:text-gray-400">Action</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500 dark:text-gray-400">Target Type</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500 dark:text-gray-400">Target ID</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500 dark:text-gray-400">Detail</th>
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

  if (entries.length === 0) {
    return (
      <div className="text-center py-12 text-gray-500 dark:text-gray-400">
        No audit log entries found.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60">
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Timestamp</th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Admin</th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Action</th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Target Type</th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Target ID</th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Detail</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
          {entries.map((entry) => (
            <tr
              key={entry.id}
              className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40 transition-colors"
            >
              <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400 whitespace-nowrap tabular-nums">
                {new Date(entry.created_at).toLocaleString()}
              </td>
              <td className="px-4 py-3 text-zinc-900 dark:text-zinc-100 font-medium">
                {entry.admin_username || `Admin #${entry.admin_id}`}
              </td>
              <td className="px-4 py-3">
                <span className="px-2 py-0.5 text-xs font-medium rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                  {entry.action}
                </span>
              </td>
              <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400 capitalize">
                {entry.target_type}
              </td>
              <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400 font-mono text-xs tabular-nums">
                #{entry.target_id}
              </td>
              <td
                className="px-4 py-3 text-zinc-500 dark:text-zinc-400 text-xs max-w-[260px] truncate font-mono"
                title={entry.metadata ? JSON.stringify(entry.metadata) : undefined}
              >
                {entry.metadata && Object.keys(entry.metadata).length > 0
                  ? JSON.stringify(entry.metadata)
                  : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
