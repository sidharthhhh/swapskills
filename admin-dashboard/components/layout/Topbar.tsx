'use client';

import { useState, useEffect, useMemo } from 'react';
import { signOut } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import { LogOut, Menu, Moon, Sun, User } from 'lucide-react';
import { AdminRole } from '@/lib/auth';
import { cn } from '@/lib/utils';

interface TopbarProps {
  name: string;
  role: AdminRole;
  onOpenMobileNav?: () => void;
}

const ROLE_BADGE_STYLES: Record<AdminRole, string> = {
  super_admin:
    'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/60',
  moderator:
    'bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60',
  analyst:
    'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
};

const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  moderator: 'Moderator',
  analyst: 'Analyst',
};

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Overview',
  '/dashboard/users': 'Users',
  '/dashboard/matches': 'Matches',
  '/dashboard/moderation': 'Moderation',
  '/dashboard/reports': 'Reports',
  '/dashboard/skills': 'Skills Catalog',
  '/dashboard/reputation': 'Reputation',
  '/dashboard/audit-log': 'Audit Log',
  '/dashboard/settings': 'Settings',
};

export default function Topbar({ name, role, onOpenMobileNav }: TopbarProps) {
  const pathname = usePathname();
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains('dark'));
  }, []);

  const toggleTheme = () => {
    const nextDark = !isDark;
    document.documentElement.classList.toggle('dark', nextDark);
    try {
      localStorage.setItem('swapskills_admin_theme', nextDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
    setIsDark(nextDark);
  };

  const pageTitle = useMemo(() => {
    if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname];
    const match = Object.keys(PAGE_TITLES)
      .filter((key) => key !== '/dashboard')
      .find((key) => pathname.startsWith(key));
    return match ? `${PAGE_TITLES[match]} Detail` : 'Console';
  }, [pathname]);

  const handleLogout = () => {
    signOut({ callbackUrl: '/login' });
  };

  return (
    <header className="h-14 flex items-center justify-between px-4 sm:px-6 bg-white/85 dark:bg-zinc-900/85 backdrop-blur-md border-b border-zinc-200/80 dark:border-zinc-800 sticky top-0 z-10">
      <div className="flex items-center gap-3">
        {onOpenMobileNav && (
          <button
            onClick={onOpenMobileNav}
            className="md:hidden p-1.5 -ml-1 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <div className="flex items-center gap-2 text-sm">
          <span className="hidden sm:inline text-zinc-400 dark:text-zinc-500 font-medium">
            Console
          </span>
          <span className="hidden sm:inline text-zinc-300 dark:text-zinc-700">/</span>
          <h2 className="font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
            {pageTitle}
          </h2>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <button
          onClick={toggleTheme}
          className="p-2 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDark ? 'Light mode' : 'Dark mode'}
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="h-4 w-px bg-zinc-200 dark:bg-zinc-800 hidden sm:block" />

        <div className="flex items-center gap-2.5">
          <div className="flex items-center justify-center w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700">
            <User className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300" />
          </div>
          <span className="hidden sm:inline text-xs font-medium text-zinc-700 dark:text-zinc-300">
            {name}
          </span>
          <span
            className={cn(
              'px-2 py-0.5 text-[11px] font-semibold rounded-md border',
              ROLE_BADGE_STYLES[role]
            )}
          >
            {ROLE_LABELS[role]}
          </span>
        </div>

        <button
          onClick={handleLogout}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors"
          aria-label="Logout"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Sign out</span>
        </button>
      </div>
    </header>
  );
}
