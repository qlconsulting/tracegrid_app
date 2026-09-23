import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { createFoundationHandler } from '@/lib/tracegrid/governance/handler';

export const dynamic = 'force-dynamic';
export const GET = withIdentityScope(createFoundationHandler(() => platformIdentity.authenticate()));
