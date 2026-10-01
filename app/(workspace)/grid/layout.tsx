import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { redirect } from 'next/navigation';
import { GridProvider } from '@/components/tracegrid/grid/GridProvider';
import { GridShell } from '@/components/tracegrid/grid/GridShell';
export default async function GridLayout({ children }: { children: React.ReactNode }) {
  const actor = await platformIdentity.authenticate();
  if (!actor) redirect('/login');
  return <GridProvider key={actor.subject} owner={actor.subject}><GridShell>{children}</GridShell></GridProvider>;
}
