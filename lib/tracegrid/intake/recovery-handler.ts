import { z } from 'zod';
import type { Identity } from '../runtime/contracts';
import { RuntimeFailure } from '../runtime/contracts';
import { requireAdministrator } from '../runtime/engine';
import { assertSameOriginBrowserRequest } from '../runtime/request-policy';
import { safeFailure } from '../runtime/sanitize';
import { readConductorBody } from '../conductor/auth';
import type { createDurableStore } from '../runtime/durable-store';

const recoveryRequest = z.object({ runId: z.string().uuid(), reason: z.string().trim().min(12).max(1000) }).strict();
export function createIntakeRecoveryHandler(dependencies: {
  authenticate: (request: Request) => Promise<Identity | null>;
  store: Pick<ReturnType<typeof createDurableStore>, 'intakeRecoveryStatus' | 'recoverIntakeGeneration'>;
}) {
  const reply = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' } });
  return async (request: Request) => {
    try {
      const actor = await dependencies.authenticate(request);
      if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to review intake recovery.', 401);
      requireAdministrator(actor);
      if (request.method === 'GET') return reply({ candidates: await dependencies.store.intakeRecoveryStatus(actor) });
      if (request.method !== 'POST') return reply({ error: { message: 'Method not allowed.' } }, 405);
      assertSameOriginBrowserRequest(request);
      const raw = await readConductorBody(request, 4096);
      const { runId, reason } = recoveryRequest.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)));
      return reply(await dependencies.store.recoverIntakeGeneration(actor, runId, reason));
    } catch (error) {
      const failure = error instanceof z.ZodError || error instanceof SyntaxError ? { code: 'invalid_arguments', message: 'Select an expired intake review and provide a recovery reason.' } : safeFailure(error);
      return reply({ error: failure }, error instanceof RuntimeFailure ? error.status : failure.code === 'invalid_arguments' ? 400 : 503);
    }
  };
}
