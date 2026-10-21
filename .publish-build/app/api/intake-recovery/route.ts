import { durableStore, platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { createIntakeRecoveryHandler } from '@/lib/tracegrid/intake/recovery-handler';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const handler = withIdentityScope(createIntakeRecoveryHandler({ authenticate: request => platformIdentity.authenticate(request), store: durableStore }));
export const GET = handler;
export const POST = handler;
