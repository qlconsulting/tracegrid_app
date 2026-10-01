import { redirect } from 'next/navigation';
import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import AxiomForgeStudio from './studio';
import './tracegrid-theme.css';

export default async function AxiomForgeStudioPage() {
  const actor = await platformIdentity.authenticate();
  if (!actor) redirect('/login');
  return <AxiomForgeStudio />;
}
