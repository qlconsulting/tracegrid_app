import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { TRACEGRID_APP_ID } from '@/lib/tracegrid/access-policy';

export const getSession = cache(async () => {
  if (process.env.TEABLE_APP_ID !== TRACEGRID_APP_ID) return null;
  const actor = await verifiedIdentity();
  if (!actor) return null;
  return { id: actor.subject, email: actor.email, role: actor.role };
});
export async function requireAuth() {
  const user = await getSession();
  if (!user) redirect('/login');
  return user;
}
