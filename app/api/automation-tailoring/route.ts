import { z } from 'zod';
import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { requireAdministrator } from '@/lib/tracegrid/runtime/engine';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { safeFailure } from '@/lib/tracegrid/runtime/sanitize';
import { allAutomationRuns, automationTables, tailorAutomationRun } from '@/lib/tracegrid/automation-tailoring';

export const runtime = 'nodejs';
export const maxDuration = 60;
const command = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('roster') }).strict(),
  z.object({ operation: z.literal('mission'), country: z.string().min(2).max(80), table: z.enum(automationTables) }).strict(),
]);

async function post(request: Request) {
  try {
    const actor = await platformIdentity.authenticate(request);
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to review automation tailoring.', 401);
    requireAdministrator(actor);
    assertSameOriginBrowserRequest(request);
    const raw = await request.text();
    if (raw.length > 8000) throw new RuntimeFailure('invalid_arguments', 'The request is too large.', 413);
    const body = command.parse(JSON.parse(raw));
    if (body.operation === 'roster') {
      const runs = allAutomationRuns();
      return Response.json({ runs: runs.length, countries: new Set(runs.map(run => run.country)).size, tables: automationTables.length });
    }
    const run = tailorAutomationRun(body.country, body.table);
    if (!run) throw new RuntimeFailure('invalid_arguments', 'That country is not on an automation table.', 400);
    return Response.json(run);
  } catch (error) {
    return Response.json({ error: error instanceof z.ZodError ? { code: 'invalid_arguments', message: 'Choose a supported automation-tailoring operation.' } : safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : error instanceof z.ZodError || error instanceof SyntaxError ? 400 : 503 });
  }
}

export const POST = withIdentityScope(post);
