import 'server-only';
import { withApiCoordination } from '@/lib/tracegrid/runtime/api-call';

/** Every wire request, including credential exchange and downloads, has its own durable api_jobs record. */
export const studioFetch: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('This connection is unavailable.');
  const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
  return withApiCoordination(url.hostname, `report-studio:${method.toLowerCase()}`, () => fetch(input, {
    ...init,
    // Automatic redirects would dispatch an unrecorded second request. Cloudflare Workers reject 'error', so a redirect comes back unfollowed.
    redirect: 'manual',
    cache: 'no-store',
  }), { signal: init?.signal || (input instanceof Request ? input.signal : undefined) });
};
