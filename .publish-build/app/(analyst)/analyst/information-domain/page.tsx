import { redirect } from 'next/navigation';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { signInKey } from '@/lib/tracegrid/runtime/identity-scope';
import { InformationDomain } from './InformationDomain';

export const dynamic = 'force-dynamic';

// The run is kept for the sign-in that started it: the page names that sign-in, and its account's address for email delivery.
export default async function InformationDomainPage() {
  const actor = await verifiedIdentity();
  if (!actor) return redirect('/login');
  return <InformationDomain session={signInKey(actor)} email={actor.email} />;
}
