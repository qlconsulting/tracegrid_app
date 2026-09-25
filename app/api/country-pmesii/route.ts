import { z } from 'zod';
import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { requireAdministrator } from '@/lib/tracegrid/runtime/engine';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { safeFailure } from '@/lib/tracegrid/runtime/sanitize';
import { COUNTRY_PMESII, pmesiiForMission, reviewCountryPmesii, syncCountryPmesii } from '@/lib/tracegrid/country-pmesii';

export const runtime = 'nodejs';
export const maxDuration = 60;
const command = z.discriminatedUnion('operation', [
  z.object({ operation: z.enum(['sync', 'review']) }).strict(),
  z.object({ operation: z.literal('relevant'), missionText: z.string().max(16000) }).strict(),
]);
let changing = false;

async function post(request: Request) {
  let lock = false;
  try {
    const actor = await platformIdentity.authenticate(request);
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to review country PMESII.', 401);
    requireAdministrator(actor);
    assertSameOriginBrowserRequest(request);
    const raw = await request.text();
    if (raw.length > 20000) throw new RuntimeFailure('invalid_arguments', 'The request is too large.', 413);
    const body = command.parse(JSON.parse(raw));
    if (body.operation === 'relevant') return Response.json({ countries: pmesiiForMission(body.missionText), directory: COUNTRY_PMESII.length });
    if (changing) throw new RuntimeFailure('task_busy', 'A country PMESII update is already running.', 409);
    changing = true;
    lock = true;
    if (body.operation === 'sync') return Response.json(await syncCountryPmesii());
    return Response.json(await reviewCountryPmesii());
  } catch (error) {
    return Response.json({ error: error instanceof z.ZodError ? { code: 'invalid_arguments', message: 'Choose a supported country PMESII operation.' } : safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : error instanceof z.ZodError || error instanceof SyntaxError ? 400 : 503 });
  } finally { if (lock) changing = false; }
}

export const POST = withIdentityScope(post);
