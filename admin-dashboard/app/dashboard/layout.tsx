import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';
import DashboardShell from '@/components/layout/DashboardShell';
import SessionProvider from '@/components/providers/SessionProvider';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user || !session.user.accessToken) {
    redirect('/login');
  }

  const { name, role } = session.user;

  return (
    <SessionProvider session={session}>
      <DashboardShell name={name} role={role}>
        {children}
      </DashboardShell>
    </SessionProvider>
  );
}
