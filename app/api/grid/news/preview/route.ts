import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { altgenPreviewImages } from '@/lib/tracegrid/altgen';
import { gridIdentity, gridFailure, gridHeaders, boundedBody } from '@/lib/tracegrid/grid/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withIdentityScope(async (request: Request) => {
  try {
    await gridIdentity(request);
    const body = await boundedBody(request, 16_000);
    const items = Array.isArray(body?.items) ? body.items.flatMap((item: unknown) => {
      if (!item || typeof item !== 'object') return [];
      const record = item as { url?: unknown; image?: unknown };
      if (typeof record.url !== 'string') return [];
      return [{ url: record.url, image: typeof record.image === 'string' ? record.image : null }];
    }).slice(0, 12) : [];
    return Response.json({ images: await altgenPreviewImages(items) }, { headers: gridHeaders });
  } catch (error) { return gridFailure(error); }
});
