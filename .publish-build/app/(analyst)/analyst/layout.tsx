import { redirect } from 'next/navigation';
import { UserMenu } from '@/components/auth/user-menu';
import Sidebar from '@/components/tracegrid/components/layout/Sidebar';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';

export const dynamic = 'force-dynamic';

// Analyst Workspace frame. It mounts no mission workspace state; each tool below is self-contained.
export default async function AnalystLayout({ children }: { children: React.ReactNode }) {
  const actor = await verifiedIdentity();
  if (!actor) redirect('/login');
  return (
    <div className="tg-shell flex h-screen w-full overflow-hidden bg-navy-950">
      <Sidebar userMenu={<UserMenu />} accountRole={actor.role} />
      <main className="relative h-full min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
        <div className="tg-page mx-auto min-h-full max-w-6xl p-4 md:p-8">{children}</div>
      </main>
    </div>
  );
}
