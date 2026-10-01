import { redirect } from 'next/navigation';
export const dynamic = 'force-dynamic';
import { UserMenu } from '@/components/auth/user-menu';
import Sidebar from '@/components/tracegrid/components/layout/Sidebar';
import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';

export default async function AnalystAxiomForgePage() {
  const actor = await platformIdentity.authenticate();
  if (!actor) redirect('/login');

  return (
    <div className="tg-shell flex h-dvh w-full overflow-hidden">
      <Sidebar userMenu={<UserMenu />} accountRole={actor.role} />
      <main aria-label="Axiom Forge" className="min-w-0 flex-1 bg-[#07070b]">
        <iframe
          title="Axiom Forge studio"
          src="/axiom-forge/studio"
          allow="clipboard-write"
          className="block h-full w-full border-0"
        />
      </main>
    </div>
  );
}
