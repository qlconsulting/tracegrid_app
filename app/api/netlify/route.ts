import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { durableStore, platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { netlifyClient } from '@/lib/tracegrid/netlify-client';
import { createNetlifyHandlers } from '@/lib/tracegrid/netlify-handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const handlers = createNetlifyHandlers({ identity: platformIdentity, client: netlifyClient, store: durableStore });
export const GET = withIdentityScope(handlers.GET);
export const PATCH = withIdentityScope(handlers.PATCH);
