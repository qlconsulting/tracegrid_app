import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { gridIdentity, gridFailure, gridHeaders } from '@/lib/tracegrid/grid/server';
import { gridNews } from '@/lib/tracegrid/grid/news';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = withIdentityScope(async (request: Request) => {
  try { await gridIdentity(request); return Response.json(await gridNews(), { headers: gridHeaders }); }
  catch (error) { return gridFailure(error); }
});
