import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { gridIdentity, gridFailure, gridHeaders, boundedBody } from '@/lib/tracegrid/grid/server';
import { loadGridMedia } from '@/lib/tracegrid/grid/media';
export const runtime = 'nodejs';
export const maxDuration = 60;
export const POST = withIdentityScope(async (request: Request) => {
  try {
    await gridIdentity(request); assertSameOriginBrowserRequest(request);
    const body = await boundedBody(request, 5000);
    if (typeof body?.url !== 'string') throw new RuntimeFailure('invalid_arguments', 'Enter a direct public media link.', 400);
    const media = await loadGridMedia(body.url);
    return new Response(new Uint8Array(media.bytes), { headers: { ...gridHeaders, 'Content-Type': media.mime, 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'attachment' } });
  } catch (error) { return gridFailure(error); }
});
