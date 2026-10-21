import { z } from 'zod';
import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { requireAdministrator } from '@/lib/tracegrid/runtime/engine';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { safeFailure } from '@/lib/tracegrid/runtime/sanitize';
import { referenceForMission, referenceSlice } from '@/lib/tracegrid/command-source-reference';
import { refuseBaselineWrite } from '@/lib/tracegrid/intelligence/contradictions';
import { COMMAND_SOURCE_REFERENCE } from '@/lib/tracegrid/command-source-catalog';

export const runtime = 'nodejs';
export const maxDuration = 60;
const command = z.discriminatedUnion('operation', [
  z.object({ operation: z.enum(['sync', 'scrub']) }).strict(),
  z.object({ operation: z.literal('relevant'), missionText: z.string().max(16000) }).strict(),
]);
async function post(request: Request) {
  try {
    const actor = await platformIdentity.authenticate(request);
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to review the source directory.', 401);
    requireAdministrator(actor);
    assertSameOriginBrowserRequest(request);
    const raw = await request.text();
    if (raw.length > 20000) throw new RuntimeFailure('invalid_arguments', 'The request is too large.', 413);
    const body = command.parse(JSON.parse(raw));
    if (body.operation === 'relevant') return Response.json({ sources: referenceSlice(referenceForMission(body.missionText)), directory: COMMAND_SOURCE_REFERENCE.length });
    refuseBaselineWrite();
  } catch (error) {
    return Response.json({ error: error instanceof z.ZodError ? { code: 'invalid_arguments', message: 'Choose a supported source-directory operation.' } : safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : error instanceof z.ZodError || error instanceof SyntaxError ? 400 : 503 });
  }
}

export const POST = withIdentityScope(post);
