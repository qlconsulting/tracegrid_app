import 'server-only';
import { durableStore } from '../runtime/bootstrap';
import { findEnabledListedUser } from '../runtime/listed-user';
import type { Identity } from '../runtime/contracts';
import { traceGridCaller } from '../conductor/auth';
import { withConductorScope } from '../conductor/scope';
import { createIntakeService } from './service';
import type { IntakeJob } from './runner';

const service = createIntakeService(durableStore);
const LANE_WAIT_MS = 120_000;

/** Runs a signed background preparation. The account is checked against the live user directory again before any generation. */
export async function continueIntake(job: IntakeJob) {
  try {
    const listed = await findEnabledListedUser(job.actor.email);
    const role = listed?.role === 'Administrator' ? 'administrator' : 'user';
    if (!listed || listed.id !== job.actor.subject || role !== job.actor.role) return;
    const actor: Identity = { subject: listed.id, email: listed.email, role };
    await withConductorScope(traceGridCaller(actor), () => service.resume(actor, job.requestId, job.operation, job.mission, { laneWaitMs: LANE_WAIT_MS }));
  } catch {
    console.error('[TraceGrid intake runner] Preparation needs a saved-status check.');
  }
}
