'use client';

import { useState, useCallback, useMemo, memo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  Handshake,
  Shield,
  Flag,
  BookOpen,
  TrendingUp,
  ScrollText,
  Settings,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { AdminRole } from '@/lib/auth';
import { hasAccess, Feature } from '@/lib/rbac';
import { cn } from '@/lib/utils';

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  feature: Feature;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Overview', href: '/dashboard', icon: LayoutDashboard, feature: 'overview' },
  { label: 'Users', href: '/dashboard/users', icon: Users, feature: 'users' },
  { label: 'Matches', href: '/dashboard/matches', icon: Handshake, feature: 'matches' },
  { label: 'Moderation', href: '/dashboard/moderation', icon: Shield, feature: 'moderation' },
  { label: 'Reports', href: '/dashboard/reports', icon: Flag, feature: 'reports' },
  { label: 'Skills', href: '/dashboard/skills', icon: BookOpen, feature: 'skills' },
  { label: 'Reputation', href: '/dashboard/reputation', icon: TrendingUp, feature: 'reputation' },
  { label: 'Audit Log', href: '/dashboard/audit-log', icon: ScrollText, feature: 'audit-log' },
  { label: 'Settings', href: '/dashboard/settings', icon: Settings, feature: 'settings' },
];

interface SidebarProps {
  role: AdminRole;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const SidebarContent = memo(function SidebarContent({
  accessibleItems,
  pathname,
  collapsed,
  onToggleCollapse,
  onNavigate,
  isMobile,
}: {
  accessibleItems: NavItem[];
  pathname: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onNavigate?: () => void;
  isMobile?: boolean;
}) {
  return (
    <div className="flex flex-col h-full bg-white dark:bg-zinc-900 border-r border-zinc-200/90 dark:border-zinc-800">
      {/* Brand Header */}
      <div className="flex items-center justify-between h-14 px-4 border-b border-zinc-200/80 dark:border-zinc-800">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className={cn(
            'flex items-center gap-2.5 min-w-0',
            collapsed && !isMobile && 'mx-auto'
          )}
        >
          <div className="w-7 h-7 rounded-lg bg-zinc-900 dark:bg-indigo-500 flex items-center justify-center text-white text-xs font-bold tracking-tight shrink-0 shadow-sm">
            SS
          </div>
          {(!collapsed || isMobile) && (
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight truncate">
                SwapSkills
              </span>
              <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
                Ops
              </span>
            </div>
          )}
        </Link>

        {isMobile && onNavigate && (
          <button
            onClick={onNavigate}
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto py-3 px-2.5">
        <ul className="space-y-0.5">
          {accessibleItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href ||
              (item.href !== '/dashboard' && pathname.startsWith(item.href));

            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    'flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors relative',
                    isActive
                      ? 'bg-zinc-100 dark:bg-zinc-800/90 text-zinc-950 dark:text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-100',
                    collapsed && !isMobile && 'justify-center px-2'
                  )}
                  title={collapsed && !isMobile ? item.label : undefined}
                >
                  <Icon
                    className={cn(
                      'w-4 h-4 shrink-0',
                      isActive
                        ? 'text-indigo-600 dark:text-indigo-400'
                        : 'text-zinc-400 dark:text-zinc-500'
                    )}
                  />
                  {(!collapsed || isMobile) && (
                    <span className="truncate">{item.label}</span>
                  )}
                  {isActive && (!collapsed || isMobile) && (
                    <span className="ml-auto w-1.5 h-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Collapse Toggle (Desktop) */}
      {!isMobile && (
        <div className="p-2.5 border-t border-zinc-200/80 dark:border-zinc-800">
          <button
            onClick={onToggleCollapse}
            className="flex items-center justify-center w-full gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <>
                <ChevronLeft className="w-4 h-4" />
                <span>Collapse</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
});

export default function Sidebar({ role, mobileOpen = false, onCloseMobile }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();

  const accessibleItems = useMemo(
    () => NAV_ITEMS.filter((item) => hasAccess(role, item.feature)),
    [role]
  );

  const toggleCollapse = useCallback(() => {
    setCollapsed((prev) => !prev);
  }, []);

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden md:block h-screen sticky top-0 shrink-0 z-20 transition-[width] duration-200',
          collapsed ? 'w-16' : 'w-60'
        )}
      >
        <SidebarContent
          accessibleItems={accessibleItems}
          pathname={pathname}
          collapsed={collapsed}
          onToggleCollapse={toggleCollapse}
        />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div
            className="fixed inset-0 bg-zinc-950/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] h-full z-50">
            <SidebarContent
              accessibleItems={accessibleItems}
              pathname={pathname}
              collapsed={false}
              onToggleCollapse={toggleCollapse}
              onNavigate={onCloseMobile}
              isMobile
            />
          </aside>
        </div>
      )}
    </>
  );
}
