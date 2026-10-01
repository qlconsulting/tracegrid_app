import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { durableStore, platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { createAgentMissionDetailsHandler } from '@/lib/tracegrid/agent-mission-details';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const GET = withIdentityScope(createAgentMissionDetailsHandler({
  authenticate: request => platformIdentity.authenticate(request),
  store: durableStore,
}));
