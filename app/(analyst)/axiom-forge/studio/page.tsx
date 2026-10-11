import { redirect } from 'next/navigation';
import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { AxiomForgeFrame } from './studio-frame';
import './tracegrid-theme.css';
export const dynamic = 'force-dynamic';

const RUN_ID = /^conductor_[0-9a-f-]{36}$/i;

export default async function AxiomForgeStudioPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await platformIdentity.authenticate();
  if (!actor) redirect('/login');
  const params = await searchParams;
  const runId = typeof params.run === 'string' && RUN_ID.test(params.run) ? params.run : '';
  return <AxiomForgeFrame runId={runId} />;
}
