import { captureMissionAgentKnowledge } from '../mission-agent-knowledge';
import { providerAccountTool } from '../provider-account-tools';
import { createConductorLearningStore } from '../conductor/learning-review';
import { reservedIntakePreparation } from '../intake/learning-scope';
import { INTAKE_GENERATION_MS, INTAKE_RECOVERY_NOTICE, INTAKE_RELEASED_NOTICE, boundedIntakeGeneration, intakeGenerationId, intakeRecoveryCandidate, releasableIntakeRun } from '../intake/generation-lifecycle';
import { retainHistory } from './history-retention';
import { administrativeView, customerRegistry } from './customer-view';
import { randomUUID } from "node:crypto";
import { calledToolGrantMissing, grantCalledTool } from "./call-grant";
import { authorizeTask, requireAccount, requireAdministrator } from "./engine";
import { RuntimeFailure, publicConnection, type Connection, type Identity, type Invocation, type LearningReviews, type RuntimeStore, type TaskContext } from "./contracts";
import { digest } from "./validation";
import { preserveHumanLocks } from "../intake/prefill";
import { workspaceSchema, workspacePatchSchema, type Commit, type Completion, type Journal, type RuntimeState, type Workspace } from "./persistence-types";
import { authorizeDestination } from "./network";
import { CONDUCTOR_ID, POST_MISSION_LEARNING, configurationDigest, conductorMethod, deferredIntakeEntry, deferredLearningReview, deferredOutcome, learningEntry, readLearningScope, reviewReceipt, toolMethod, type LearningRepository, type Methodology, type CognitiveRun } from './learning';
import { safeFailure, sanitize } from './sanitize';
import { agentSkillsSchema, hasKnownSkillAgents, resolveAgentConfiguration, type SkillScope } from '../skills';
import { applyConductorFoundation } from '../governance/foundation';
import { AGENT_REPLICA_COUNT } from '../governance/split-ops';
import { providerAccessView } from '../tool-access';
import { createSourceStore, projectedSource } from '../source-retrieval/store';
import { createIntakeStore, savedIntakeReview, serverReadiness } from '../intake/store';
import { intakeCapabilityReview } from '../intake/capabilities';
import { savedSessionWorkspaces } from './session-workspace';
import { commitStanding } from './reconciliation';
import { archiveWorkspace, assertWorkspaceRevision, cleanWorkspace } from './lifecycle';
import { reviewedEvidence } from './evidence-governance';
import { agentHandoff } from './agent-handoff';
import { executionGuidance } from '../governance/execution';
import { createUsageLimitStore } from '../governance/usage-limits';

import { assertConductorCognitive, createConductorStore, projectedRun, runConfiguration, validGrant } from '../conductor/store';
import { terminal } from '../conductor/contracts';
import { acceptedPlan, needsHumanPlan } from '../conductor/plan-review';
import { gridlockRoutedGrant } from '../conductor/gridlock-grants';
import { machineCaller } from '../conductor/scope';
export type AtomicStore = <T>(operation:string, change:(state:RuntimeState)=>AtomicMutation<T>)=>Promise<T>;
export type AtomicMutation<T> = { value: T; changed?: boolean; completion?: Completion; entityKey?: string; rejection?: Commit["rejection"] };
function replace<T>(items: T[], value: T, matches: (item: T) => boolean) { const index = items.findIndex(matches); if (index < 0) items.push(value); else items[index] = value; }
function contextFor(state: RuntimeState, id: string, actor: Identity): TaskContext | null {
  const stored = state.tasks.find(task => task.id === id);
  if (!stored) return null;
  const retrieval = stored.purpose === 'source-retrieval' ? state.sourceRetrievals?.find(item => item.id === stored.missionId && item.taskIds.includes(stored.id)) : undefined;
  const mission = retrieval ? { id: retrieval.id, state: retrieval.settled || Date.now() >= Date.parse(retrieval.deadline) ? 'paused' as const : 'active' as const, authorizedSubjects: [retrieval.caller.subject] } : state.missions.find(item => item.id === stored.missionId);
  const agent = state.agents.find(item => item.id === stored.agentId);
  const connection = state.connections.find(item => item.id === stored.connectionId);
  const tool = state.tools.find(item => item.id === stored.toolId);
  if (!mission?.authorizedSubjects.includes(actor.subject) || !agent || !connection || !tool) return null;
  const { status: _status, ...task } = stored;
  if (!task.methodology && agent.configuration.learningMethod) task.methodology = agent.configuration.learningMethod as TaskContext['task']['methodology'];
  const conductor = state.conductorRuns?.find(item => item.run.id === mission.id);
  if(conductor&&(!validGrant(state,agent.id,tool.id,mission.id)||needsHumanPlan(conductor)&&!acceptedPlan(conductor)))return null;
  const scopedMission = conductor && (terminal(conductor.run.status) || Date.now() >= Date.parse(conductor.deadline)) ? { ...mission, state: 'paused' as const } : mission;
  const grants = conductor?.toolGrants ?? state.grants;
  const denied = conductor && state.grants.some(item => item.agentId === agent.id && item.connectionId === connection.id && item.toolId === tool.id && !item.enabled);
  const administratorProbe = stored.purpose === 'harmless-test' && actor.role === 'administrator' && mission.state !== 'closed';
  const gridlockRouted = Boolean(conductor && task.purpose === 'collection' && gridlockRoutedGrant(conductor.toolGrants, agent.id, tool.id, connection.id));
  const context = { mission: scopedMission, agent: { id: agent.id, enabled: agent.enabled && (administratorProbe || (retrieval ? retrieval.agentIds.includes(agent.id) : agent.missionIds.includes(mission.id))), missionId: mission.id, configurationDigest: configurationDigest(runConfiguration(state, agent.id, mission.id)) }, task, connection, tool, grant: denied ? null : grants.find(item => item.agentId === agent.id && item.connectionId === connection.id && item.toolId === tool.id) ?? null, gridlockRouted };
  return { ...context, revision: digest(context) };
}
/**
 * The deferred learning receipts a tool call carries, from the state its record is saved on: the agent's own and, for a
 * specialist's call, the Conductor's oversight receipt. `saved` is what the running invocation record keeps.
 */
function deferredReceipts(state: RuntimeState, context: TaskContext): { reviews: LearningReviews; saved: Pick<Invocation, 'methodology' | 'learningReview' | 'conductorReview' | 'conductorMethodology'> } {
  // Every tool run, including source retrieval, administrator tests and missions without a learning policy, runs without learning until its mission ends.
  const method = toolMethod(context);
  const intake = context.task.purpose === 'source-retrieval';
  const agent = deferredLearningReview(context.agent.id, method);
  const conductor = state.agents.find(item => item.id === CONDUCTOR_ID);
  const oversightMethod = !intake && conductor && context.agent.id !== CONDUCTOR_ID ? conductorMethod(method, context.agent.id, configurationDigest(runConfiguration(state, conductor.id, context.mission.id))) : undefined;
  const oversight = oversightMethod ? deferredLearningReview(CONDUCTOR_ID, oversightMethod) : undefined;
  return { reviews: { agent, conductor: oversight, conductorMethodology: oversightMethod }, saved: { methodology: method, learningReview: reviewReceipt(agent), conductorReview: oversight ? reviewReceipt(oversight) : undefined, conductorMethodology: oversightMethod } };
}
function currentConnection(state: RuntimeState, id: string, revision: number): Connection {
  const connection = state.connections.find(item => item.id === id);
  if (!connection || connection.revision !== revision) throw new RuntimeFailure("permission_denied", "Connection settings changed. Refresh before continuing.", 409);
  return connection;
}
/** Unique database commit keys provide compare-and-swap across instances. Every
 * result, evidence item, QA handoff and final task status commits in one record.
 * Full results stay in their completion record, rather than every later snapshot.
 */
/** Source analysis, automatic previews and conversation each hold their own lane, so a preview never queues ahead of source analysis. */
function cognitiveLane(run:CognitiveRun){return intakeGenerationId(run)?`${run.subject}:${run.method.family==='intake:source-review'?'source':run.method.family==='intake:cues'?'preview':'conversation'}`:'execution';}
function releaseIntakeRun(state:RuntimeState,run:CognitiveRun){
  const at=new Date().toISOString();run.status='indeterminate';run.finishedAt=at;run.error=INTAKE_RELEASED_NOTICE;
  const preparation=state.intakeOperations?.find(item=>item.id===intakeGenerationId(run)&&item.subject===run.subject);
  if(preparation?.status==='running'){preparation.status='indeterminate';preparation.error=INTAKE_RELEASED_NOTICE;}
  (state.agentHandoffs??=[]).push(agentHandoff({id:run.id,missionId:run.missionId,taskId:run.id,agentId:run.agentId,phase:run.method.family,status:run.status,error:run.error,learningQueued:false}));
}
const permanentCommitFailure = (message: string) => /larger than durable storage|exceeds supported storage bounds|not valid JSON|integrity check|text-cell bound/.test(message);
/** Storage gave no answer to a commit's writes, even after the journal's own retries; a refusal is not sent again. */
const unansweredCommit = (error: unknown) => error instanceof RuntimeFailure && error.code === 'storage_unavailable' && error.unanswered === true;
/** An unanswered commit is sent again after 0.25, 0.5 and 0.75 s while nothing is saved at its version; no send starts 10 s or more after its first. */
const UNANSWERED_COMMIT_RETRIES = 3;
const UNANSWERED_COMMIT_PAUSE_MS = 250;
const UNANSWERED_COMMIT_WINDOW_MS = 10_000;
export function createDurableStore(journal: Journal, learning?: LearningRepository) {
  let queued: Promise<unknown> = Promise.resolve();
  const alone = <T>(work: () => Promise<T>) => { const run = queued.then(work, work); queued = run.then(() => undefined, () => undefined); return run; };
  function learningStorage() { if (!learning) throw new RuntimeFailure('learning_unavailable','Mandatory learning storage is unavailable. Execution is blocked.',503); return learning; }
  /** No run reads or saves learning while it is under way. `stage` names an ended mission whose outcomes, with that user's intake outcomes and source retrievals, are saved now. A mission without a Conductor run is saved once none of its tasks or generations is still open. */
  async function flushLearning(stage?:{missionId:string;subject:string}, force=false) {
    const head=(await journal.head()).state;const caller=machineCaller();
    const learningStage=Boolean(stage&&force&&(!caller||head.conductorRuns?.some(run=>run.run.id===stage.missionId&&run.caller.subject===caller.subject)));
    const finished=(missionId:string)=>Boolean(head.conductorRuns?.some(run=>run.run.id===missionId&&run.lifecycle?.ended)||head.sourceRetrievals?.some(run=>run.id===missionId));
    const standalone=(missionId:string)=>!head.conductorRuns?.some(run=>run.run.id===missionId)&&!head.sourceRetrievals?.some(run=>run.id===missionId)&&!head.tasks.some(task=>task.missionId===missionId&&task.status!=='finished')&&!head.cognitiveRuns?.some(run=>run.missionId===missionId&&run.status==='running');
    const pending = (head.pendingLearning ?? []).filter(entry=>entry.missionId.startsWith('intake:')?learningStage&&deferredIntakeEntry(head.cognitiveRuns,entry,stage!.subject):(!caller||head.conductorRuns?.some(run=>run.run.id===entry.missionId&&run.caller.subject===caller.subject)||head.sourceRetrievals?.some(run=>run.id===entry.missionId&&run.caller.subject===caller.subject))&&(learningStage&&finished(entry.missionId)||standalone(entry.missionId)||!deferredOutcome(head,entry))); if (!pending.length) return;
    for (const entry of pending) { try { await learningStorage().append(entry); } catch (error) { throw error instanceof RuntimeFailure ? error : new RuntimeFailure('learning_unavailable','Learning storage could not save recorded outcomes. Execution is blocked.',503); } }
    const keys = new Set(pending.map(entry => `${entry.agentId}:${entry.outcome}:${entry.key}:${entry.runId}`));
    await atomic('learning-recorded', state => { state.pendingLearning = (state.pendingLearning ?? []).filter(entry => !keys.has(`${entry.agentId}:${entry.outcome}:${entry.key}:${entry.runId}`)); return { value: undefined }; });
  }
  /** `settle: false` leaves results held back after an unanswered save held, for a save that reports another save's failure. */
  async function atomic<T>(operation: string, change: (state: RuntimeState) => AtomicMutation<T>, options: { settle?: boolean } = {}): Promise<T> {
    return alone(async () => {
      const commitId = randomUUID();
      let reason = 'The journal did not accept the commit.', unanswered = 0;
      // Results held back after an unanswered save are saved first, so this change reads them.
      if (options.settle !== false) await journal.settle?.();
      for (let attempt = 0; attempt < 8; attempt++) {
        const current = await journal.head();
        const state = structuredClone(current.state);
        const result = change(state);
        if (result.changed === false) return result.value;
        retainHistory(state);
        const commit: Commit = { version: current.version + 1, commitId, state, ...(result.completion ? { completion: result.completion } : {}), ...(result.rejection ? { rejection: result.rejection } : {}) };
        const firstSent = Date.now();
        let rebuild = false;
        while (!rebuild) {
          try { await journal.append(commit, operation, result.entityKey); return result.value; }
          catch (error) {
            // Saved after all? The row at this commit's version answers, even when later commits sit on top of it.
            const standing = await commitStanding(journal, commit);
            if (standing === 'saved') return result.value;
            reason = error instanceof Error && error.message ? error.message : reason;
            // Nothing is saved at this commit's version, so sending the same commit again cannot apply its change twice.
            const pause = UNANSWERED_COMMIT_PAUSE_MS * (unanswered + 1);
            if (standing === 'open' && unansweredCommit(error) && unanswered < UNANSWERED_COMMIT_RETRIES && Date.now() + pause - firstSent < UNANSWERED_COMMIT_WINDOW_MS) { unanswered++; await new Promise(resolve => setTimeout(resolve, pause)); continue; }
            const lostRace = /newer runtime commit is already saved|Unique key conflict|did not keep this runtime commit/i.test(reason);
            if (standing === 'taken' || (lostRace && attempt < 7)) { rebuild = true; continue; }
            if (error instanceof RuntimeFailure) throw error;
            if (permanentCommitFailure(reason) || attempt === 7) throw new RuntimeFailure('storage_unavailable', `The durable commit failed (${reason}). No uncommitted state was accepted.`, 503);
            rebuild = true;
          }
        }
      }
      throw new RuntimeFailure('storage_unavailable', `The durable commit failed (${reason}). No uncommitted state was accepted.`, 503);
    });
  }
  const store: RuntimeStore = {
    durable: true,
    async registry(actor) {
      requireAccount(actor);
      const state = (await journal.head()).state;
      const completed = await journal.completions();
      const owner = `tracegrid-user:${actor.subject}`;
      const owns = (caller: { subject: string }) => actor.role === 'administrator' || caller.subject === owner;
      const ownedRuns = (state.conductorRuns ?? []).filter(item => owns(item.caller));
      const conductorMissionIds = new Set(ownedRuns.map(item => item.run.id));
      const missionIds = new Set(state.missions.filter(item => item.authorizedSubjects.includes(actor.subject) || conductorMissionIds.has(item.id)).map(item => item.id));
      for(const retrieval of state.sourceRetrievals??[])if(owns(retrieval.caller))missionIds.add(retrieval.id);
      const visible = completed.filter(item => missionIds.has(item.invocation.missionId));
      const running = state.invocations.filter(item => item.status === "running" && missionIds.has(item.missionId));
      // Calls a lapsed step settled (saved failed, with no completion row) and base reads are retrievals too, so they are listed with their outcomes.
      const listed = new Set(visible.map(item => item.invocation.id));
      const settled = state.invocations.filter(item => item.status !== "running" && item.finishedAt && missionIds.has(item.missionId) && !listed.has(item.id));
      const baseCalls = (state.baseCalls ?? []).filter(item => missionIds.has(item.missionId)).map(item => ({ ...item }) as Invocation);
      const baseEvidence = ownedRuns.filter(record => missionIds.has(record.run.id)).flatMap(record => (record.collection ?? []).filter(item => item.connectionId === 'base-api'));
      const registry = { activeMissionId:state.workspace.activeMissionId??null, connections: state.connections.map(publicConnection), tools: state.tools, grants: state.grants, providerAccess: providerAccessView(state), cognitiveRuns: (state.cognitiveRuns ?? []).filter(run => run.subject === actor.subject || conductorMissionIds.has(run.missionId)).slice(-100).reverse(), conductorRuns: ownedRuns.slice(-100).reverse().map(record => projectedRun(record, state)), sourceRetrievals: (state.sourceRetrievals??[]).filter(record=>owns(record.caller)).slice(-100).reverse().map(record=>projectedSource(state,record)),
        agents: state.agents.map(({ id, name, role }) => ({ id, name, role })),
        missions: state.missions.filter(item => missionIds.has(item.id)).map(({ id, name, specification }) => ({ id, name: specification?.name || name })),
        tasks: state.tasks.filter(item => missionIds.has(item.missionId)).map(({ id, missionId, agentId, connectionId, toolId, status }) => ({ id, missionId, agentId, connectionId, toolId, status })),
        invocations: [...running, ...settled, ...baseCalls, ...visible.map(item => item.invocation)].sort((a, b) => b.startedAt.localeCompare(a.startedAt)), evidence: [...visible.flatMap(item => item.evidence), ...baseEvidence].map(item=>reviewedEvidence(state,item)), handoffs: visible.map(item => item.handoff) };
      return administrativeView(actor) ? registry : customerRegistry(registry);
    },
    async reviewLearning(expected, actor) {
      // The reservation saves this receipt itself. This separate save serves a reservation that could not compute it.
      const state = (await journal.head()).state;
      const context = contextFor(state, expected.task.id, actor);
      if (!context || context.revision !== expected.revision) throw new RuntimeFailure('permission_denied','Task changed before learning review.',403);
      authorizeTask(context, actor); const receipts = deferredReceipts(state, context);
      await atomic('review-agent-learning', current => {
        const latest = contextFor(current,expected.task.id,actor);
        if (!latest || latest.revision !== expected.revision) throw new RuntimeFailure('permission_denied','Task changed during learning review.',403);
        const invocation = current.invocations.find(item => item.taskId === context.task.id && item.status === 'running');
        if (!invocation) throw new RuntimeFailure('learning_unavailable','Learning review requires a reserved execution.',409);
        Object.assign(invocation,receipts.saved); return {value:undefined};
      });
      return receipts.reviews;
    },
    async deleteConnection(id,actor) {
      requireAdministrator(actor);
      await atomic('delete-connection',state=>{
        if(!state.connections.some(item=>item.id===id))throw new RuntimeFailure('not_configured','This connection no longer exists.',404);
        if(state.invocations.some(item=>item.connectionId===id&&item.status==='running'))throw new RuntimeFailure('task_busy','Reconcile the running execution before deleting this connection.',409);
        state.connections=state.connections.filter(item=>item.id!==id);state.tools=state.tools.filter(item=>item.connectionId!==id);state.grants=state.grants.filter(item=>item.connectionId!==id);state.tasks=state.tasks.filter(item=>item.connectionId!==id||item.status==='finished');return {value:undefined};
      });
    },
    async getConnection(id) { return (await journal.head()).state.connections.find(item => item.id === id) ?? null; },
    async loadTask(id, actor) { return contextFor((await journal.head()).state, id, actor); },
    async ensureCallGrant(id, actor) {
      // Only a missing grant row is written. A call whose row exists adds no pass to the commit queue: it waits for the saves
      // already queued in this store, as before, then reads the saved head. Its reservation re-checks the task against the newest state.
      const needed = (state: RuntimeState, preview: TaskContext) => (actor.role === 'administrator' || !providerAccountTool(preview.tool)) && calledToolGrantMissing(state, preview.agent.id, preview.connection.id, preview.tool.id);
      await queued;
      const head = (await journal.head()).state;
      const current = contextFor(head, id, actor);
      if (!current || !needed(head, current)) return current;
      await atomic('grant-called-tool', state => {
        const preview = contextFor(state, id, actor);
        if (!preview || !needed(state, preview)) return { changed: false, value: false };
        grantCalledTool(state, preview.agent.id, preview.connection.id, preview.tool.id);
        return { value: true };
      });
      return contextFor((await journal.head()).state, id, actor);
    },
    async reserveInvocation(expected, actor) {
      const invocationId = randomUUID();
      const reserved = await atomic("reserve-invocation", state => {
        const context = contextFor(state, expected.task.id, actor);
        if (!context || context.revision !== expected.revision) throw new RuntimeFailure("permission_denied", "Task permissions changed before reservation.", 403);
        authorizeTask(context, actor);
        // The learning receipt is saved in the reservation, so a call commits twice: here and when it finishes. A receipt that
        // cannot be computed is left to the engine's own review, which records that failure on the reserved call as before.
        let receipts: ReturnType<typeof deferredReceipts> | undefined;
        try { receipts = deferredReceipts(state, context); } catch { receipts = undefined; }
        const existing = state.invocations.find(item => item.taskId === context.task.id);
        // A retry that finds its own reservation already saved returns a receipt only if that saved record carries one.
        if (existing) return { changed: false, value: { acquired: existing.id === invocationId, invocation: existing, reviews: existing.learningReview ? receipts?.reviews : undefined } };
        const invocation: Invocation = { id: invocationId, taskId: context.task.id, missionId: context.mission.id, agentId: context.agent.id, connectionId: context.connection.id, toolId: context.tool.id, startedAt: new Date().toISOString(), finishedAt: null, durationMs: null, status: "running", externalRequestReference: null, error: null };
        state.invocations.push(receipts ? { ...invocation, ...receipts.saved } : invocation); state.tasks.find(item => item.id === context.task.id)!.status = "running";
        return { value: { acquired: true, invocation, reviews: receipts?.reviews }, entityKey: invocation.id };
      });
      if (!reserved.acquired && reserved.invocation.status !== "running") {
        const completion = (await journal.completions(reserved.invocation.id))[0];
        if (!completion) throw new RuntimeFailure("audit_unavailable", "The completed task's audit record is missing. Do not repeat its call.", 503);
        return { acquired: false, invocation: completion.invocation };
      }
      if (!reserved.acquired) return { acquired: false, invocation: reserved.invocation };
      // The engine copies the receipt onto its record only after it re-reads the task, as it did when the receipt was saved separately.
      const { methodology: _methodology, learningReview: _review, conductorReview: _conductorReview, conductorMethodology: _conductorMethodology, ...invocation } = reserved.invocation;
      return reserved.reviews ? { acquired: true, invocation, reviews: reserved.reviews } : { acquired: true, invocation };
    },
    async finishInvocation(invocation, evidence, handoff) {
      await atomic("finish-invocation", state => {
        const existing = state.invocations.find(item => item.taskId === invocation.taskId);
        if (!existing || existing.id !== invocation.id) throw new RuntimeFailure("audit_unavailable", "The task reservation does not match its result.", 503);
        if (existing.status !== "running") return { value: undefined, changed: false };
        if(invocation.status==='succeeded'&&!existing.learningReview)throw new RuntimeFailure('learning_unavailable','Mandatory learning review was not persisted.',503);
        if(invocation.methodology&&invocation.learningReview&&!['learning_conflict','learning_unavailable'].includes(invocation.error?.code??'')) {
          const entry=learningEntry({agentId:invocation.agentId,method:invocation.methodology,runId:invocation.id,taskId:invocation.taskId,missionId:invocation.missionId,status:invocation.status,result:invocation.status==='succeeded'?`Provider completed. Content validation pending. Evidence: ${evidence.map(item=>item.id).join(', ')}. Result: ${String(JSON.stringify(invocation.result)).slice(0,2000)}`:`${invocation.error?.code}: ${invocation.error?.message}`});
          (state.pendingLearning??=[]).push(entry);
          if(invocation.conductorMethodology)state.pendingLearning.push(learningEntry({...entry,agentId:CONDUCTOR_ID,sourceAgentId:invocation.agentId,method:invocation.conductorMethodology}));
        }
        (state.agentHandoffs??=[]).push(agentHandoff({id:invocation.id,missionId:invocation.missionId,taskId:invocation.taskId,agentId:invocation.agentId,phase:handoff.stage,status:invocation.status,output:sanitize(invocation.result),error:invocation.error?.message,evidenceIds:evidence.map(item=>item.id),toolId:invocation.toolId,connectionId:invocation.connectionId,learningQueued:Boolean(invocation.methodology&&invocation.learningReview&&!['learning_conflict','learning_unavailable'].includes(invocation.error?.code??''))}));
        const { result: _result, ...metadata } = invocation;
        replace(state.invocations, metadata, item => item.id === invocation.id); state.tasks.find(item => item.id === invocation.taskId)!.status = "finished";
        return { value: undefined, completion: { invocation, evidence, handoff }, entityKey: invocation.id };
      });
      await flushLearning();
    },
    async recordRejectedAttempt(taskId, actor, error) {
      await atomic("rejected-attempt", state => {
        const context = contextFor(state, taskId, actor);
        const rejection = { taskId, subject: actor.subject, error, at: new Date().toISOString() };
        if (!context) return { value: undefined, rejection };
        const invocation: Invocation = { id: randomUUID(), taskId, missionId: context.mission.id, agentId: context.agent.id, connectionId: context.connection.id, toolId: context.tool.id, startedAt: rejection.at, finishedAt: rejection.at, durationMs: 0, status: "blocked", externalRequestReference: null, error };
        return { value: undefined, rejection, entityKey: invocation.id, completion: { invocation, evidence: [], handoff: { invocationId: invocation.id, missionId: invocation.missionId, taskId, stage: "blocked-requirement", outcome: "blocked", evidenceIds: [], error } } };
      });
    },
    async configureConnection(connection, actor) {
      requireAdministrator(actor);
      await atomic("configure-connection", state => {
        const existing = state.connections.find(item => item.id === connection.id);
        if (existing && digest(existing) === digest(connection)) return { value: undefined, changed: false };
        if (connection.revision !== (existing?.revision ?? 0) + 1) throw new RuntimeFailure("permission_denied", "Connection settings changed. Refresh before saving.", 409);
        replace(state.connections, connection, item => item.id === connection.id); return { value: undefined };
      });
    },
    async replaceDiscoveredTools(id, revision, tools, health) {
      await atomic("discover-tools", state => { const connection = currentConnection(state, id, revision); state.tools = [...state.tools.filter(item => item.connectionId !== id), ...tools]; Object.assign(connection, health); return { value: undefined }; });
    },
    async setConnectionHealth(id, revision, health) { await atomic("check-connection", state => { Object.assign(currentConnection(state, id, revision), health); return { value: undefined }; }); },
    async registerTool(tool, actor) {
      requireAdministrator(actor);
      await atomic("register-tool", state => {
        currentConnection(state, tool.connectionId, tool.connectionRevision);
        const current = state.tools.find(item => item.id === tool.id);
        if (tool.source === "mcp-discovery" && current?.schemaDigest !== tool.schemaDigest) throw new RuntimeFailure("tool_unavailable", "The discovered contract changed. Refresh before reviewing it.");
        replace(state.tools, tool, item => item.id === tool.id); return { value: undefined };
      });
    },
    async setGrant(grant, actor) {
      requireAdministrator(actor);
      await atomic("set-tool-grant", state => {
        if (grant.enabled) {
          currentConnection(state, grant.connectionId, grant.connectionRevision);
          if (!state.tools.some(item => item.id === grant.toolId && item.available && item.schemaDigest === grant.schemaDigest) || !state.agents.some(item => item.id === grant.agentId && item.enabled)) throw new RuntimeFailure("tool_unavailable", "The agent or tool changed before its grant was saved.");
        }
        replace(state.grants, grant, item => item.agentId === grant.agentId && item.connectionId === grant.connectionId && item.toolId === grant.toolId); return { value: undefined };
      });
    },
    async setToolAccess(access, actor) {
      requireAdministrator(actor);
      await atomic('set-tool-access', state => {
        if (!state.agents.some(agent => agent.id === access.agentId)) throw new RuntimeFailure('invalid_arguments', 'Choose an existing agent.', 400);
        const known = providerAccessView(state).some(item => item.scope === access.scope);
        if (!known) throw new RuntimeFailure('invalid_arguments', 'Choose a supplied integration or a connected tool source.', 400);
        const next = { scope: access.scope, agentId: access.agentId, enabled: access.enabled };
        state.toolAccess = [...(state.toolAccess ?? []).filter(item => !(item.scope === next.scope && item.agentId === next.agentId)), next];
        return { value: undefined };
      });
    },
    async createHarmlessTestTask(input, actor) {
      requireAdministrator(actor); const taskId = randomUUID();
      return atomic("create-test-task", state => {
        if (!state.tasks.some(item => item.id === taskId)) state.tasks.push({ ...input, id: taskId, purpose: "harmless-test", writeApproval: null, status: "queued" });
        grantCalledTool(state, input.agentId, input.connectionId, input.toolId);
        const context = contextFor(state, taskId, actor);
        if (!context) throw new RuntimeFailure("permission_denied", "Select an authorized mission and assigned agent.", 403);
        authorizeTask(context, actor); return { value: taskId };
      });
    },
  };
  return Object.assign(store, {
    async learningTables(agentId:string,actor:Identity) { requireAdministrator(actor);await flushLearning();return readLearningScope(learningStorage(),agentId); },
    /** The mission has ended: its outcomes and the user's intake outcomes recorded before that point are saved ahead of learning for all agents. */
    async conductorSaveLearning(caller:{subject:string},missionId:string) {
      const record=(await journal.head()).state.conductorRuns?.find(item=>item.run.id===missionId&&item.caller.subject===caller.subject);
      if(!record?.lifecycle?.ended)throw new RuntimeFailure('approval_required',POST_MISSION_LEARNING,409);
      await flushLearning({missionId,subject:caller.subject},true);
    },
    async intakeRecoveryStatus(actor:Identity) {
      requireAdministrator(actor);const state=(await journal.head()).state;
      return (state.cognitiveRuns??[]).map(run=>intakeRecoveryCandidate(run,state.intakeOperations??[])).filter(item=>item!==null);
    },
    async recoverIntakeGeneration(actor:Identity,runId:string,reason:string) {
      requireAdministrator(actor);const explanation=reason.trim();if(explanation.length<12||explanation.length>1000)throw new RuntimeFailure('invalid_arguments','Explain why this expired intake review is being released (12–1,000 characters).',400);
      return atomic('recover-intake-generation',state=>{
        const run=state.cognitiveRuns?.find(item=>item.id===runId);
        if(run?.recovery&&intakeGenerationId(run))return {changed:false,value:{runId,recoveredAt:run.recovery.at}};
        if(!run||!intakeRecoveryCandidate(run,state.intakeOperations??[]))throw new RuntimeFailure('permission_denied','Only an expired intake generation with its matching saved preparation can be recovered.',409);
        const at=new Date().toISOString();run.status='indeterminate';run.finishedAt=at;run.error='An administrator released this expired intake reservation. The generation outcome remains unconfirmed and was not replayed.';run.recovery={at,administrator:actor.subject,reason:explanation};
        const preparation=state.intakeOperations!.find(item=>item.id===intakeGenerationId(run)&&item.subject===run.subject)!;
        if(preparation.status==='running'){preparation.status='indeterminate';preparation.error=run.error;}
        (state.agentHandoffs??=[]).push(agentHandoff({id:run.id,missionId:run.missionId,taskId:run.id,agentId:run.agentId,phase:run.method.family,status:run.status,error:run.error,learningQueued:false}));
        return {value:{runId,recoveredAt:at}};
      });
    },
    async runCognitive<T>(agentId:string,missionId:string,procedure:Omit<Methodology,'configurationDigest'>,actor:Identity,execute:(review:import('./learning').LearningReview,configuration:Record<string,unknown>,signal?:AbortSignal)=>Promise<T>, missionScope?:SkillScope):Promise<T> {
      const authorized=(await journal.head()).state;
      if(actor.role==='administrator')requireAdministrator(actor);else if(actor.role==='user')requireAccount(actor);else { if(missionScope)throw new RuntimeFailure('permission_denied','Machine callers cannot override mission configuration.',403);assertConductorCognitive(authorized,agentId,missionId,actor); }
      const initial=authorized;const agent=initial.agents.find(item=>item.id===agentId&&item.enabled);
      if(!agent)throw new RuntimeFailure('permission_denied','The assigned agent is unavailable.',403);
      const scope = missionScope ?? initial.missions.find(item => item.id === missionId)?.specification;
      if(scope && !hasKnownSkillAgents(scope, initial.agents)) throw new RuntimeFailure('invalid_arguments','Choose an existing agent for every mission skill assignment.',400);
      const effective = missionScope ? applyConductorFoundation(agentId, {...resolveAgentConfiguration(agentId, agent.configuration, scope),executionGovernance:executionGuidance(agentId,initial)}) : runConfiguration(initial,agentId,missionId);
      const {learningMethod:_learningMethod,...withoutLearning}=effective;
      const intakePreparation=(state:RuntimeState)=>reservedIntakePreparation(state,{actor,agentId,missionId,family:procedure.family,scope:missionScope});
      const initialIntake=intakePreparation(initial);
      const method={...procedure,configurationDigest:configurationDigest(effective)};const review=deferredLearningReview(agentId,method);
      const run:CognitiveRun={id:randomUUID(),subject:actor.subject,agentId,missionId,method,review:reviewReceipt(review),status:'running',startedAt:new Date().toISOString()};
      if(initial.conductorRuns?.some(record=>record.run.id===missionId&&record.caller.subject===actor.subject&&record.run.agents.some(item=>item.id===agentId)))run.knowledge=captureMissionAgentKnowledge(agentId,effective,run.startedAt);
      const intakeGeneration=Boolean(intakeGenerationId(run));if(intakeGeneration)run.leaseExpiresAt=new Date(Date.parse(run.startedAt)+INTAKE_GENERATION_MS).toISOString();
      let reserved:RuntimeState|undefined;
      await atomic('reserve-cognitive-run',state=>{if(initialIntake&&!intakePreparation(state))throw new RuntimeFailure('permission_denied','The intake preparation changed before generation.',409);const now=Date.now();const lane=cognitiveLane(run);for(const stale of (state.cognitiveRuns??[]).filter(item=>item.agentId===agentId&&cognitiveLane(item)===lane&&releasableIntakeRun(item,now)))releaseIntakeRun(state,stale);const open=(state.cognitiveRuns??[]).filter(item=>item.agentId===agentId&&item.status==='running'&&cognitiveLane(item)===lane);const room=intakeGeneration||lane!=='execution'?1:AGENT_REPLICA_COUNT;if(open.length>=room)throw new RuntimeFailure('task_busy',open.some(item=>intakeRecoveryCandidate(item,state.intakeOperations??[]))?INTAKE_RECOVERY_NOTICE:room===1?'This agent has an unfinished generation. Wait or reconcile that run first.':`This agent already has ${room} generations in flight.`,409);(state.cognitiveRuns??=[]).push(run);reserved=state;return {value:undefined};});
      let result:T;let failure:unknown;
      // The reservation commit was made on the newest state, so generation checks it without another read.
      const generate=async(signal?:AbortSignal)=>{signal?.throwIfAborted();const latest=reserved??(await journal.head()).state;reserved=undefined;if(initialIntake&&!intakePreparation(latest))throw new RuntimeFailure('permission_denied','The intake preparation changed before generation.',409);if(actor.role!=='administrator'&&actor.role!=='user')assertConductorCognitive(latest,agentId,missionId,actor);const current=latest.agents.find(item=>item.id===agentId&&item.enabled);const currentScope=missionScope??latest.missions.find(item=>item.id===missionId)?.specification;if(!current||digest(missionScope?applyConductorFoundation(agentId,{...resolveAgentConfiguration(agentId,current.configuration,currentScope),executionGovernance:executionGuidance(agentId,latest)}):runConfiguration(latest,agentId,missionId))!==digest(effective))throw new RuntimeFailure('permission_denied','Agent configuration changed before generation.',403);signal?.throwIfAborted();return execute(review,withoutLearning,signal);};
      try {if(intakeGeneration&&Date.now()>=Date.parse(run.leaseExpiresAt!))throw new RuntimeFailure('timeout','The intake generation lease expired before execution. No generation was started.',504);result=intakeGeneration?await boundedIntakeGeneration(generate,Math.max(1,Date.parse(run.leaseExpiresAt!)-Date.now())):await generate();}catch(error){failure=error;}
      await atomic('finish-cognitive-run',state=>{const saved=state.cognitiveRuns!.find(item=>item.id===run.id)!;if(saved.status!=='running')throw new RuntimeFailure('task_busy','This intake reservation was already reconciled. Its late result was discarded.',409);saved.status=failure?(intakeGeneration&&safeFailure(failure).code==='timeout'?'indeterminate':'failed'):'succeeded';saved.finishedAt=new Date().toISOString();(state.agentHandoffs??=[]).push(agentHandoff({id:run.id,missionId,taskId:run.id,agentId,phase:method.family,status:saved.status,output:sanitize(result),error:failure?safeFailure(failure).message:undefined}));if(failure)saved.error=safeFailure(failure).message;const missionRun=state.conductorRuns?.find(item=>item.run.id===missionId&&item.caller.subject===actor.subject);if(missionRun)(missionRun.diagnostics??=[]).push({agentId,phase:method.family,cognitiveRunId:run.id,at:saved.finishedAt,status:saved.status,...(failure?{error:safeFailure(failure).message}:{output:sanitize(result)})});const entry=learningEntry({agentId,method,runId:run.id,taskId:run.id,missionId,status:saved.status,result:failure?safeFailure(failure).message:`Output passed schema and citation checks; operator review required. Output: ${String(JSON.stringify(result)).slice(0,2000)}`});state.pendingLearning=[...(state.pendingLearning??[]).filter(item=>!missionId.startsWith('intake:')||!item.missionId.startsWith('intake:')||item.agentId!==entry.agentId||item.outcome!==entry.outcome||item.key!==entry.key),entry];return {value:undefined};});
      await flushLearning();if(failure)throw failure;return result!;
    },
    async health() { const head = await journal.head(); return { revision: head.version, providerVerified: head.state.invocations.some(item => item.status === "succeeded") }; },
    async workspace(actor: Identity) { requireAccount(actor); return workspaceSchema.parse((await journal.head()).state.workspace); },
    async workspaceHistory(actor:Identity) {
      requireAccount(actor);const state=(await journal.head()).state;
      // Saved session workspaces carry no owner, so only the administrator may browse them.
      if(actor.role==='administrator')return {archives:[...(state.workspaceHistory??[]),...savedSessionWorkspaces(state)],audits:state.workspaceAudits??[]};
      return {archives:(state.workspaceHistory??[]).filter(item=>item.actor===actor.subject),audits:(state.workspaceAudits??[]).filter(item=>item.actor===actor.subject)};
    },
    async resetWorkspace(actor:Identity,revision:number) {
      requireAccount(actor);return atomic('reset-workspace',state=>{assertWorkspaceRevision(state.workspace,revision);if(state.workspace.activeMissionId)throw new RuntimeFailure('task_busy','Finish, cancel or reconcile the active mission before opening a new workspace.',409);archiveWorkspace(state,actor.subject,'New mission workspace');state.workspace=cleanWorkspace(state.workspace);(state.workspaceAudits??=[]).push({id:randomUUID(),type:'workspace-reset',at:new Date().toISOString(),actor:actor.subject,message:'Saved draft and reports to workspace history before reset.'});return {value:state.workspace};});
    },
    async saveWorkspace(input: Partial<Workspace>, actor: Identity,revision?:number) {
      requireAccount(actor); const patch = workspacePatchSchema.parse(input);
      try {
        return await atomic("save-workspace", state => {
          if(revision!==undefined)assertWorkspaceRevision(state.workspace,revision);
          if(state.workspace.activeMissionId&&(patch.draft||patch.plan!==undefined))throw new RuntimeFailure('task_busy','The current mission owns this workspace. Finish, cancel or reconcile it before editing the next draft.',409);
          if(patch.draft)patch.draft=preserveHumanLocks(state.workspace.draft,patch.draft);
          const workspace = workspaceSchema.parse({ ...state.workspace, ...patch,revision:(state.workspace.revision??0)+1 }) as Workspace;
          if(patch.plan||patch.briefing)archiveWorkspace(state,actor.subject,'Plan or report replaced');
          if (!hasKnownSkillAgents(workspace.draft, state.agents) || (workspace.plan && !hasKnownSkillAgents(workspace.plan.mission, state.agents))) throw new RuntimeFailure('invalid_arguments', 'Choose an existing agent for every mission skill assignment.', 400);
          state.workspace = workspace;
          if (patch.plan && workspace.plan) {
            const id = `mission_${digest([actor.subject, workspace.plan.generatedAt, workspace.plan.mission]).slice(0, 24)}`;
            if (!state.missions.some(item => item.id === id)) { state.missions.push({ id, name: workspace.plan.mission.name, state: "paused", authorizedSubjects: [actor.subject], specification: workspace.plan.mission }); }
          }
          return { value: workspace };
        });
      } catch(error) {
        // The failure is recorded without saving a held-back copy of this change, since the caller is told it was not saved.
        const failure=safeFailure(error);if(['storage_unavailable','audit_unavailable'].includes(failure.code)){try{await atomic('workspace-persistence-failure',state=>{(state.workspaceAudits??=[]).push({id:randomUUID(),type:'persistence-failure',at:new Date().toISOString(),actor:actor.email,missionId:state.workspace.activeMissionId??undefined,message:failure.message.slice(0,2000)});return {value:undefined};},{settle:false});}catch{/* The journal may be unavailable; the caller still retains its recoverable draft. */}throw new RuntimeFailure('storage_unavailable','TraceGrid could not persist the workspace change. The active mission was not reset or closed; keep the recoverable draft and reconcile persistence before continuing.',503);}throw error;
      }
    },
    async approvedOrigins() { return (await journal.head()).state.approvedOrigins; },
    async approveOrigin(input: string, actor: Identity) {
      requireAdministrator(actor); let origin: string;
      try { origin = new URL(input).origin; } catch { throw new RuntimeFailure("destination_blocked", "Enter an HTTPS destination.", 400); }
      authorizeDestination(input, [origin]);
      await atomic("approve-destination", state => { if (!state.approvedOrigins.includes(origin)) state.approvedOrigins.push(origin); return { value: undefined }; }); return { origin };
    },
    async saveAgentConfiguration(agentId: string, section: string, value: unknown, actor: Identity) {
      requireAdministrator(actor);
      if(agentId==='a1'&&['rag','specification','prompt','documentation'].includes(section))throw new RuntimeFailure('permission_denied','The Conductor foundation is locked. Changes require an approved, versioned application release.',403);
      if (section === 'skills') { const checked = agentSkillsSchema.safeParse(value); if (!checked.success) throw new RuntimeFailure('invalid_arguments', 'Choose valid agent skills and instructions.', 400); value = checked.data; }
      await atomic("save-agent-configuration", state => { const agent = state.agents.find(item => item.id === agentId); if (!agent) throw new RuntimeFailure("permission_denied", "The selected agent does not exist.", 403); agent.configuration[section] = value; return { value: undefined }; });
    },
    async intakeCapabilities(actor: Identity, mission: import('../intelligence-types').Mission) { requireAccount(actor); return intakeCapabilityReview((await journal.head()).state,mission); },
    /** Everything an intake preparation consults before generating, from one read. */
    async intakePreparationContext(actor: Identity, mission: import('../intelligence-types').Mission) {
      requireAccount(actor);const state=(await journal.head()).state,records=state.intakeOperations??[];
      return {configurations:state.agents.map(({id,configuration})=>({id,configuration})),capabilities:intakeCapabilityReview(state,mission),review:savedIntakeReview(records,actor,mission),readiness:serverReadiness(records,actor,mission)};
    },
    async agentConfigurations(actor: Identity) { requireAdministrator(actor); return (await journal.head()).state.agents.map(({ id, configuration }) => ({ id, configuration })); },
    /** Server-side read for a signed-in account's own intake and planning. The configuration API keeps using agentConfigurations. */
    async missionAgentConfigurations(actor: Identity) { requireAccount(actor); return (await journal.head()).state.agents.map(({ id, configuration }) => ({ id, configuration })); },
  }, createConductorLearningStore(journal,atomic,learningStorage,(subject,missionId)=>flushLearning({missionId,subject},true)), createConductorStore(journal,atomic), createSourceStore(journal,atomic), createIntakeStore(journal,atomic), createUsageLimitStore(journal,atomic));
}
