import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { createAnalystAxiomHandler } from '@/lib/analyst-axiom';
import { POST as originalAxiomForgePost } from '@/vendor/axiom-forge/app/api/ai/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Preserve the original client's /api/ai URL and all upstream action contracts.
// This adapter adds only TraceGrid account access; it has no mission/run context.
export const POST = createAnalystAxiomHandler({
  authenticate: request => platformIdentity.authenticate(request),
  execute: originalAxiomForgePost,
});
