'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { Shield, MessageSquare, FileText, Users, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import api from '@/lib/api';

type QueueMode = 'flagged' | 'all_posts';

interface FlaggedItem {
  id: number;
  content_type: 'message' | 'post' | 'comment' | 'user';
  snippet: string;
  author_id?: number;
  author_username: string;
  reporter_count: number;
  status?: string;
  community_name?: string;
  created_at: string;
  _isReport?: boolean;
  _reportId?: number;
}

const CONTENT_TYPE_ICONS: Record<string, React.ElementType> = {
  message: MessageSquare,
  post: FileText,
  comment: Users,
  user: Users,
};

const CONTENT_TYPE_STYLES: Record<string, string> = {
  message: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  post: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
  comment: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  user: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
};

function SkeletonQueue() {
  return (
    <div className="space-y-2">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="animate-pulse p-3 rounded-lg border border-zinc-200 dark:border-zinc-800">
          <div className="h-4 bg-zinc-200 dark:bg-zinc-800 rounded w-3/4 mb-2" />
          <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-1/2" />
        </div>
      ))}
    </div>
  );
}

export default function ModerationPage() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const [queueMode, setQueueMode] = useState<QueueMode>('flagged');
  const [selectedItem, setSelectedItem] = useState<FlaggedItem | null>(null);
  const [actionError, setActionError] = useState('');

  const { data: items = [], isLoading } = useQuery<FlaggedItem[]>({
    queryKey: ['admin', 'moderation', queueMode],
    queryFn: async () => {
      const token = session?.user.accessToken;
      if (queueMode === 'all_posts') {
        const postsRes = await api.get('/api/v1/admin/posts', {
          headers: { Authorization: `Bearer ${token}` },
          params: { page: 1, limit: 50 },
        });
        return (postsRes.data.data?.posts ?? [])
          .filter((p: any) => p.status !== 'removed')
          .map((p: any) => ({
            id: p.id,
            content_type: 'post' as const,
            snippet: p.content ?? '',
            author_id: p.author_id,
            author_username: p.author_username ?? p.author?.username ?? 'Unknown',
            community_name: p.community_name,
            status: p.status,
            reporter_count: p.status === 'flagged' ? 1 : 0,
            created_at: p.created_at,
          }));
      }

      const [postsRes, reportsRes] = await Promise.all([
        api.get('/api/v1/admin/posts', {
          headers: { Authorization: `Bearer ${token}` },
          params: { status: 'flagged', page: 1, limit: 50 },
        }),
        api.get('/api/v1/admin/reports', {
          headers: { Authorization: `Bearer ${token}` },
          params: { status: 'open', page: 1, limit: 50 },
        }),
      ]);

      const flaggedPosts: FlaggedItem[] = (postsRes.data.data?.posts ?? []).map((p: any) => ({
        id: p.id,
        content_type: 'post',
        snippet: p.content ?? '',
        author_id: p.author_id,
        author_username: p.author_username ?? p.author?.username ?? 'Unknown',
        community_name: p.community_name,
        status: p.status,
        reporter_count: 1,
        created_at: p.created_at,
      }));

      const openReports: FlaggedItem[] = (reportsRes.data.data?.reports ?? []).map((r: any) => ({
        id: r.id,
        content_type: (['message', 'comment', 'post', 'user'].includes(r.target_type)
          ? r.target_type
          : 'post') as FlaggedItem['content_type'],
        snippet: r.target_preview || r.detail || `Reported for: ${r.reason}`,
        author_id: r.target_author_id ?? (r.target_type === 'user' ? r.target_id : undefined),
        author_username: r.reported_username ?? r.reporter_username ?? 'Unknown',
        status: r.status,
        reporter_count: 1,
        created_at: r.created_at,
        _isReport: true,
        _reportId: r.id,
      }));

      return [...flaggedPosts, ...openReports];
    },
    enabled: !!session?.user?.accessToken,
  });

  const moderationAction = useMutation({
    mutationFn: async ({
      item,
      action,
    }: {
      item: FlaggedItem;
      action: 'dismiss' | 'remove_content' | 'remove_and_suspend';
    }) => {
      const token = session?.user.accessToken;
      if (item._isReport) {
        const reportId = item._reportId ?? item.id;
        await api.put(
          `/api/v1/admin/reports/${reportId}`,
          {
            resolution:
              action === 'dismiss'
                ? 'dismiss'
                : action === 'remove_content'
                ? 'remove_content'
                : 'suspend_user',
          },
          { headers: { Authorization: `Bearer ${token}` } }
        );
      } else {
        if (action === 'dismiss') {
          await api.put(
            `/api/v1/admin/posts/${item.id}/status`,
            { status: 'active' },
            { headers: { Authorization: `Bearer ${token}` } }
          );
        } else {
          await api.delete(`/api/v1/admin/posts/${item.id}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (action === 'remove_and_suspend' && item.author_id) {
            await api.put(
              `/api/v1/admin/users/${item.author_id}/status`,
              { status: 'suspended', reason: `Suspended for post #${item.id}` },
              { headers: { Authorization: `Bearer ${token}` } }
            );
          }
        }
      }
    },
    onSuccess: () => {
      setActionError('');
      queryClient.invalidateQueries({ queryKey: ['admin', 'moderation'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'reports'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] });
      setSelectedItem(null);
    },
    onError: (err: any) => {
      setActionError(
        err?.response?.data?.error?.message || err?.message || 'Moderation action failed'
      );
    },
  });

  const getAge = (dateStr: string) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const hours = Math.max(0, Math.floor(diff / (1000 * 60 * 60)));
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Shield className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          <div>
            <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
              Content Moderation
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Review flagged content, keyword-caught posts, and open reports
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-200 dark:border-zinc-800">
          <button
            onClick={() => {
              setQueueMode('flagged');
              setSelectedItem(null);
            }}
            className={cn(
              'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
              queueMode === 'flagged'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            )}
          >
            Flagged Queue
          </button>
          <button
            onClick={() => {
              setQueueMode('all_posts');
              setSelectedItem(null);
            }}
            className={cn(
              'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
              queueMode === 'all_posts'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            )}
          >
            All Community Posts
          </button>
        </div>
      </div>

      {actionError && (
        <div className="px-4 py-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {actionError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 min-h-[520px]">
        {/* Left: Content Queue */}
        <div className="glass-panel rounded-xl flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-200/80 dark:border-zinc-800">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {queueMode === 'flagged' ? 'Flagged & Reported Queue' : 'Active Community Posts'} ({items.length})
            </h2>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[600px]">
            {isLoading ? (
              <SkeletonQueue />
            ) : items.length === 0 ? (
              <div className="text-center py-16 text-zinc-500 dark:text-zinc-400 text-sm">
                {queueMode === 'flagged'
                  ? 'Queue is clear — no flagged content or open reports.'
                  : 'No active community posts found.'}
              </div>
            ) : (
              items.map((item) => {
                const Icon = CONTENT_TYPE_ICONS[item.content_type] || FileText;
                const isSelected =
                  selectedItem?.id === item.id && selectedItem?._isReport === item._isReport;

                return (
                  <button
                    key={`${item._isReport ? 'report' : 'post'}-${item.id}`}
                    onClick={() => setSelectedItem(item)}
                    className={cn(
                      'w-full text-left p-3 rounded-lg border transition-colors',
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                        : 'border-zinc-200/80 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                    )}
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <span
                        className={cn(
                          'px-1.5 py-0.5 text-[11px] font-medium rounded flex items-center gap-1 capitalize',
                          CONTENT_TYPE_STYLES[item.content_type] || CONTENT_TYPE_STYLES.post
                        )}
                      >
                        <Icon className="w-3 h-3" />
                        {item.content_type}
                      </span>
                      <span className="text-[11px] text-zinc-400">{getAge(item.created_at)}</span>
                      {item.status === 'flagged' && (
                        <span className="ml-auto text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                          Flagged
                        </span>
                      )}
                      {item._isReport && (
                        <span className="ml-auto text-[11px] text-red-600 dark:text-red-400 font-medium">
                          Report #{item.id}
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] text-zinc-800 dark:text-zinc-200 line-clamp-2">
                      {item.snippet}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                      Target user: <span className="font-medium">{item.author_username}</span>
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Selected Item Preview */}
        <div className="glass-panel rounded-xl flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-200/80 dark:border-zinc-800">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Preview & Decision
            </h2>
          </div>
          <div className="flex-1 overflow-y-auto p-5">
            {selectedItem ? (
              <div>
                <div className="mb-4">
                  <div className="flex items-center gap-2 mb-2">
                    <span
                      className={cn(
                        'px-2 py-0.5 text-xs font-medium rounded capitalize',
                        CONTENT_TYPE_STYLES[selectedItem.content_type] || CONTENT_TYPE_STYLES.post
                      )}
                    >
                      {selectedItem.content_type}
                    </span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      by{' '}
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                        {selectedItem.author_username}
                      </span>
                    </span>
                    {selectedItem.community_name && (
                      <span className="text-xs text-zinc-400">in {selectedItem.community_name}</span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400">
                    Created {new Date(selectedItem.created_at).toLocaleString()}
                  </p>
                </div>

                <div className="p-4 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 rounded-lg mb-6">
                  <p className="text-sm text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap">
                    {selectedItem.snippet}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() =>
                      moderationAction.mutate({ item: selectedItem, action: 'dismiss' })
                    }
                    disabled={moderationAction.isPending}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {selectedItem._isReport ? 'Dismiss Report' : 'Approve & Keep'}
                  </button>
                  <button
                    onClick={() =>
                      moderationAction.mutate({ item: selectedItem, action: 'remove_content' })
                    }
                    disabled={moderationAction.isPending}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors disabled:opacity-50"
                  >
                    Remove Content
                  </button>
                  <button
                    onClick={() =>
                      moderationAction.mutate({ item: selectedItem, action: 'remove_and_suspend' })
                    }
                    disabled={moderationAction.isPending}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50"
                  >
                    Remove + Suspend Author
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center h-64 text-zinc-400 dark:text-zinc-500 text-sm">
                Select an item from the queue to review
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
