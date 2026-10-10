import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { gridIdentity, gridFailure, gridHeaders, boundedBody } from '@/lib/tracegrid/grid/server';
import { tubeonSummaries } from '@/lib/tracegrid/tubeon-summary';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export const POST = withIdentityScope(async (request: Request) => {
  try {
    await gridIdentity(request);
    assertSameOriginBrowserRequest(request);
    const body = await boundedBody(request, 16_000);
    return Response.json({ summaries: await tubeonSummaries(body?.items) }, { headers: gridHeaders });
  } catch (error) { return gridFailure(error); }
});
