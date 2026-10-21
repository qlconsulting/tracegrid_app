import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { intelligenceDictionary } from '@/lib/tracegrid/intelligence/dictionary';
import { frameworksForIdentity } from '@/lib/tracegrid/intelligence/frameworks';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

export const GET = withIdentityScope(async (request: Request) => {
  const actor = await platformIdentity.authenticate(request);
  if (!actor) return Response.json({ error: 'Sign in to view intelligence context.' }, { status: 401, headers });
  const [dictionary, frameworks] = await Promise.all([intelligenceDictionary(), frameworksForIdentity(actor)]);
  return Response.json({ ...dictionary, frameworks }, { headers });
});
