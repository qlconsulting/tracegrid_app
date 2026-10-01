import { redirect } from 'next/navigation';
import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { AxiomForgeFrame } from './studio-frame';
import './tracegrid-theme.css';
export const dynamic = 'force-dynamic';

export default async function AxiomForgeStudioPage() {
  const actor = await platformIdentity.authenticate();
  if (!actor) redirect('/login');
  return <AxiomForgeFrame />;
}
