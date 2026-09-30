import { missionDraftSchema, type Mission } from '../intelligence-types';
import type { Identity } from '../runtime/contracts';
import type { RuntimeState } from '../runtime/persistence-types';
import { preparationSnapshot } from './store';
import { digest } from '../runtime/validation';
import { matchesIntakeDigest } from './receipt';

/** Advisory learning is limited to the authenticated owner's exact, running preparation. */
export function reservedIntakePreparation(state: RuntimeState, input: { actor: Identity; agentId: string; missionId: string; family: string; scope: unknown }): boolean {
  if (input.agentId !== 'a1' || !['administrator', 'user'].includes(input.actor.role) || !/^intake:[a-f0-9-]{36}$/i.test(input.missionId)) return false;
  const record = state.intakeOperations?.find(item => item.id === input.missionId.slice(7) && item.subject === input.actor.subject && item.status === 'running');
  if (!record) return false;
  const phases: Record<string, string[]> = { review: ['intake:review'], cues: ['intake:cues'], 'source-review': ['intake:source-review'], prompt: ['intake:review', 'intake:prompt'], optimize: ['intake:review', 'intake:prompt'] };
  if (!phases[record.operation]?.includes(input.family)) return false;
  const mission = missionDraftSchema.safeParse(input.scope);
  return mission.success && (record.operation === 'source-review'
    ? record.digest === digest(preparationSnapshot(record.operation, input.scope as Mission, record.sourceReviewContractVersion))
    : matchesIntakeDigest(record.digest, input.scope as Mission));
}
