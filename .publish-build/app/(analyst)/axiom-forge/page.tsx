import { redirect } from 'next/navigation';
export const dynamic = 'force-dynamic';
import { UserMenu } from '@/components/auth/user-menu';
import Sidebar from '@/components/tracegrid/components/layout/Sidebar';
import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';

const RUN_ID = /^conductor_[0-9a-f-]{36}$/i;

export default async function AnalystAxiomForgePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await platformIdentity.authenticate();
  if (!actor) redirect('/login');
  const params = await searchParams;
  const runId = typeof params.run === 'string' && RUN_ID.test(params.run) ? params.run : '';
  const src = runId ? `/axiom-forge/studio?run=${encodeURIComponent(runId)}` : '/axiom-forge/studio';

  return (
    <div className="tg-shell flex h-dvh w-full overflow-hidden">
      <Sidebar userMenu={<UserMenu />} accountRole={actor.role} />
      <main aria-label="Axiom Forge" className="min-w-0 flex-1 bg-[#07070b]">
        <iframe
          title="Axiom Forge studio"
          src={src}
          allow="clipboard-write"
          className="block h-full w-full border-0"
        />
      </main>
    </div>
  );
}
