import 'server-only';
import { randomUUID } from 'node:crypto';
import { acceptedPlan } from './plan-review';
import { continuableLapse, expiredExecutionLease } from './store';
import { terminal, type StoredRun } from './contracts';
import { TRACEGRID_APP, traceGridCaller } from './auth';
import { TRACEGRID_BASE } from './contracts';
import { withConductorScope } from './scope';
import { withWorkspaceSession } from '../runtime/session-workspace';
import type { createDurableStore } from '../runtime/durable-store';
import type { createInteractiveConductor } from './interactive';
import type { RuntimeState } from '../runtime/persistence-types';
import type { ListedUser } from '../runtime/listed-user';

// A drive runs inside the minute Cron Trigger's 15-minute wall time. A step starts only while a full renewed step (330 s plus saves) still fits.
export const DRIVE_START_WINDOW_MS = 440000;
export const DRIVE_STEP_LIMIT = 40;
export async function driveSteps(step: (commandId: string) => Promise<boolean>, now: () => number = Date.now): Promise<number> {
  const started = now();
  for (let count = 1; count <= DRIVE_STEP_LIMIT; count++) if (!await step(randomUUID()) || now() - started >= DRIVE_START_WINDOW_MS) return count;
  return DRIVE_STEP_LIMIT;
}

// Internal enumeration authority, used only after a signed scheduler request. It cannot own a mission.
const scanner = { appId: TRACEGRID_APP, baseId: TRACEGRID_BASE, subject: 'tracegrid-user:mission-scheduler' };
/** An expired plan discussion can be saved as not applied. Plan acceptance stays a human stop. */
export function discussionReleaseEligible(record: StoredRun, state?: Pick<RuntimeState, 'invocations' | 'cognitiveRuns'>): boolean {
  const flow = record.workflow;
  return Boolean(state && flow?.step==='plan-review' && flow.activeCommand && flow.review && !flow.review.accepted && !record.cancellation && !record.lifecycle?.ended
    && !terminal(record.run.status) && (continuableLapse(state, record) || expiredExecutionLease(state, record)));
}

/** An expired manual-specification reservation is closed as interrupted. Generation is not started again. */
export function specificationReleaseEligible(record: StoredRun, state?: Pick<RuntimeState, 'invocations' | 'cognitiveRuns'>): boolean {
  const flow = record.workflow;
  return Boolean(state && record.conductorSpecification?.status==='generating' && flow?.step==='define-conductor' && flow.activeCommand && !record.cancellation && !record.lifecycle?.ended
    && !terminal(record.run.status) && (continuableLapse(state, record) || expiredExecutionLease(state, record)));
}

function commandOpen(record: StoredRun, state?: Pick<RuntimeState, 'invocations' | 'cognitiveRuns'>): boolean {
  if (!record.workflow?.activeCommand) return true;
  if (!state) return false;
  return continuableLapse(state, record) || expiredExecutionLease(state, record);
}

export function backgroundEligible(record: StoredRun, state?: Pick<RuntimeState, 'invocations' | 'cognitiveRuns'>): boolean {
  const flow = record.workflow;
  return Boolean(record.caller.appId===TRACEGRID_APP && record.caller.baseId===TRACEGRID_BASE && flow && acceptedPlan(record) && !record.cancellation && !record.lifecycle?.ended
    && !terminal(record.run.status) && commandOpen(record, state) && !flow.awaitingApproval
    && !['done', 'plan-review', 'define-conductor', 'plan'].includes(flow.step)
    && (!record.conductorSpecification || record.conductorSpecification.status === 'accepted'));
}

/** Before plan approval the runner advances only preparation, and only after the run's owner accepted Mission Conductor curation. */
export function preparationEligible(record: StoredRun, state?: Pick<RuntimeState, 'invocations' | 'cognitiveRuns'>): boolean {
  const flow = record.workflow, curation = record.conductorSpecification;
  return Boolean(record.caller.appId===TRACEGRID_APP && record.caller.baseId===TRACEGRID_BASE && flow && !acceptedPlan(record) && !record.cancellation && !record.lifecycle?.ended
    && !terminal(record.run.status) && commandOpen(record, state) && !flow.awaitingApproval && !flow.awaitingPlanApproval
    && ['define-conductor', 'plan'].includes(flow.step)
    && curation?.status === 'accepted' && curation.accepted?.subject === record.caller.subject);
}

/** Each invocation claims at most one existing durable step. No browser cookie or stored session is used. */
export function createMissionRunner({ store, service, lookupOwner, lookupOwnerById=async()=>null, ready=()=>true }: {
  store: ReturnType<typeof createDurableStore>;
  service: Pick<ReturnType<typeof createInteractiveConductor>, 'advance'>;
  lookupOwner(email: string): Promise<ListedUser | null>;
  lookupOwnerById?(id: string): Promise<ListedUser | null>;
  ready?:()=>boolean;
}) {
  const snapshot = () => withConductorScope<RuntimeState>(scanner, () => withWorkspaceSession<RuntimeState>(null, () => store.conductorSnapshot(scanner)));
  return {
    /** `only` limits the list to these missions: the `next dev` sweep continues only missions its own server has run. */
    async pending(only?: ReadonlySet<string>) {
      if(!ready())return [];
      const state = await snapshot();
      return (state.conductorRuns ?? []).filter(record => (!only || only.has(record.run.id)) && (backgroundEligible(record, state) || preparationEligible(record, state) || discussionReleaseEligible(record, state) || specificationReleaseEligible(record, state)))
        .sort((a, b) => a.run.updatedAt.localeCompare(b.run.updatedAt)).slice(0, 8).map(record => record.run.id);
    },
    async step(id: string, commandId: string) {
      if(!ready())return false;
      const state = await snapshot();
      const record = state.conductorRuns?.find(item => item.run.id === id);
      if (!record) return false;
      const approved = backgroundEligible(record, state);
      const settling = discussionReleaseEligible(record, state) || specificationReleaseEligible(record, state);
      if (!approved && !preparationEligible(record, state) && !settling) return false;
      // Recheck the live directory at every step. Plan approval delegates this mission; before it, only the owner's own preparation runs.
      const listed = approved ? await lookupOwner(record.workflow!.review!.accepted!.email) : await lookupOwnerById(record.caller.subject.replace(/^tracegrid-user:/, ''));
      if (!listed) return false;
      const caller = traceGridCaller({ subject: listed.id, email: listed.email, role: listed.role === 'Administrator' ? 'administrator' : 'user' });
      if (caller.subject !== record.caller.subject || approved && record.workflow!.review!.accepted!.subject !== caller.subject) return false;
      return withConductorScope(caller, () => withWorkspaceSession(record.workspaceSessionId ?? null, async () => {
        await service.advance(caller, id, commandId);
        if (settling) return false;
        const next = await store.conductorRecord(caller, id);
        const followed = await snapshot();
        return backgroundEligible(next, followed) || preparationEligible(next, followed);
      }));
    },
  };
}
