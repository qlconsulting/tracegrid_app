import { answerMissionQuestion } from './question-client';
import { specificationCommandSchema } from './specification-store';
import { administrativeView, approvalDetails, missionResponse } from '../runtime/customer-view';
import { INTAKE_BODY_LIMIT } from '../intake/source-content';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { createDurableStore } from '../runtime/durable-store';
import { RuntimeFailure, type Identity } from '../runtime/contracts';
import { assertSameOriginBrowserRequest } from '../runtime/request-policy';
import { sanitize, safeFailure } from '../runtime/sanitize';
import { missionDraftSchema } from '../intelligence-types';
import { readConductorBody, traceGridCaller } from './auth';
import { withConductorScope } from './scope';
import { withWorkspaceSession } from '../runtime/session-workspace';
import { localMissionInput } from './local-input';
import { stripSuggestionLabels, withoutSuggestionLabels } from '../intake/suggestion-labels';
import { connectedMcpProviders, refreshOptimization } from '../intake/mission-optimize';
import { projectedRun } from './store';
import { terminal } from './contracts';
import { repositoryFromRun } from '../mission-repository';
import { publishMissionRepository } from '../mission-repository-table';
import type { createInteractiveConductor } from './interactive';
import { after } from 'next/server';
import { learnAfterMission } from './learning-review';

const runId=z.string().min(1).max(160);
const command=z.discriminatedUnion('action',[
  z.object({action:z.literal('configure-conductor'),runId,commandId:z.string().uuid(),revision:z.number().int().nonnegative(),command:specificationCommandSchema}).strict(),
  z.object({action:z.literal('start'),requestId:z.string().uuid(),mission:missionDraftSchema,revision:z.number().int().nonnegative().optional()}).strict(),
  z.object({action:z.literal('ask-mission'),runId,commandId:z.string().uuid(),message:z.string().trim().min(1).max(2000)}).strict(),
  z.object({action:z.literal('review-learning'),runId}).strict(),
  z.object({action:z.literal('cancel'),runId}).strict(),
  z.object({action:z.literal('reconcile'),runId,reason:z.string().trim().min(10).max(2000)}).strict(),
  z.object({action:z.literal('conclude'),runId,status:z.enum(['blocked','escalated','conditional']),reason:z.string().trim().min(10).max(2000)}).strict(),
  z.object({action:z.literal('advance'),runId,commandId:z.string().uuid()}).strict(),
  z.object({action:z.literal('accept-plan'),runId,commandId:z.string().uuid(),revision:z.number().int().positive(),digest:z.string().regex(/^[a-f0-9]{64}$/),accepted:z.literal(true)}).strict(),
  z.object({action:z.literal('discuss-plan'),runId,commandId:z.string().uuid(),revision:z.number().int().positive(),digest:z.string().regex(/^[a-f0-9]{64}$/),message:z.string().trim().min(1).max(2000)}).strict(),
  z.object({action:z.literal('approve-refinement'),runId,commandId:z.string().uuid(),refinementId:z.string().trim().min(1).max(80)}).strict(),
  z.object({action:z.literal('ignore-refinements'),runId,commandId:z.string().uuid()}).strict(),
  z.object({action:z.literal('clarify-plan'),runId,commandId:z.string().uuid(),message:z.string().trim().min(1).max(2000)}).strict(),
  z.object({action:z.literal('resume-definitions'),runId,commandId:z.string().uuid(),revision:z.number().int().nonnegative()}).strict(),
  z.object({action:z.literal('replan'),runId,commandId:z.string().uuid()}).strict(),
  z.object({action:z.literal('approve'),runId,taskId:z.string().uuid(),digest:z.string().regex(/^[a-f0-9]{64}$/),approved:z.literal(true)}).strict(),
]);
function rawReply(data:unknown,status=200) {return Response.json(sanitize(data),{status,headers:{'Cache-Control':'private, no-store'}});}
function failed(error:unknown) {return rawReply({error:safeFailure(error)},error instanceof RuntimeFailure?error.status:error instanceof z.ZodError?400:503);}
/** Cancel, Conclude and Reconcile reply before their post-mission learning does its work. Outside a request, as in tests, the work runs before returning. */
async function afterReply(work:()=>Promise<unknown>){try{after(work);}catch{await work();}}
export function createMissionHandlers({authenticate,store,service,answerQuestion=answerMissionQuestion,wake}:{authenticate:(request?:Request)=>Promise<Identity|null>;store:ReturnType<typeof createDurableStore>;service:ReturnType<typeof createInteractiveConductor>;answerQuestion?:typeof answerMissionQuestion;wake?:(runId:string)=>void}) {
  async function inMissionWorkspace<T>(caller: ReturnType<typeof traceGridCaller>, id: string, work: () => Promise<T>): Promise<T> {
    const record = await store.conductorRecord(caller, id); // verifies stored ownership
    return withWorkspaceSession(record.workspaceSessionId ?? null, work);
  }
  async function remember(caller: ReturnType<typeof traceGridCaller>, id: string) {
    try {
      const state = await store.conductorSnapshot(caller);
      const record = state.conductorRuns?.find(item => item.run.id === id);
      if (!record || !terminal(record.run.status)) return;
      const gathered = (record.collection ?? []).map(item => ({ id: item.id, text: typeof item.data === 'string' ? item.data : JSON.stringify(item.data ?? '') }));
      await publishMissionRepository(repositoryFromRun(record.run, record.input, gathered));
    } catch { /* A missed repository write does not erase the saved mission. */ }
  }
  async function GET(request:Request) {
    try {
      const actor=await authenticate(request);if(!actor)throw new RuntimeFailure('authentication_required','Sign in to view missions.',401);
      const reply=(data:unknown)=>rawReply(missionResponse(data,actor));
      const caller=traceGridCaller(actor);
      return await withConductorScope(caller,async()=>{
        const url=new URL(request.url);const id=url.searchParams.get('runId'),requestId=url.searchParams.get('requestId');
        if(requestId){
          if(id)throw new RuntimeFailure('invalid_arguments','Look up one mission or one submission at a time.',400);
          z.string().uuid().parse(requestId);
          const state=await store.conductorSnapshot(caller);
          const record=state.conductorRuns?.find(item=>item.caller.subject===caller.subject&&item.run.requestId===requestId);
          if(!record)return reply({submission:{status:'not-found',requestId}});
          return inMissionWorkspace(caller,record.run.id,async()=>reply({submission:{status:'found',requestId},mission:await service.view(caller,record.run.id)}));
        }
        if(id)return inMissionWorkspace(caller,runId.parse(id),async()=>reply(await service.view(caller,id)));
        const state=await store.conductorSnapshot(caller);
        const missions=(state.conductorRuns??[]).filter(record=>record.caller.subject===caller.subject).slice(-100).reverse().map(record=>({id:record.run.id,name:record.mission?.name??record.input.missionRequest.objective??'Mission',status:projectedRun(record,state).status,updatedAt:record.run.updatedAt,requestId:record.run.requestId}));
        return reply({missions,capabilities:await service.capabilities(caller)});
      });
    }catch(error){return failed(error);}
  }
  async function POST(request:Request) {
    try {
      assertSameOriginBrowserRequest(request);
      const actor=await authenticate(request);if(!actor)throw new RuntimeFailure('authentication_required','Sign in to execute missions.',401);
      const caller=traceGridCaller(actor);const raw=await readConductorBody(request,INTAKE_BODY_LIMIT);
      let parsed:unknown;try{parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{throw new RuntimeFailure('invalid_arguments','Send a valid mission command.',400);}
      const input=command.safeParse(parsed);if(!input.success)throw new RuntimeFailure('invalid_arguments',input.error.issues[0]?.message??'Invalid mission command.',400);
      return await withConductorScope(caller,async()=>{
        const action=input.data;
        const reply=(data:unknown)=>{
          const view=data as {execution?:string;planReview?:{accepted?:unknown};preparation?:{phase?:string}|null;run?:{id:string};cancellation?:unknown};
          // Preparation and approved work continue on the server; the page only shows saved progress.
          if(['accept-plan','approve','resume-definitions','review-learning','advance','approve-refinement','clarify-plan'].includes(action.action)&&view.execution==='ready'&&view.planReview?.accepted&&!view.cancellation&&view.run?.id)wake?.(view.run.id);
          else if(['start','configure-conductor','advance','replan'].includes(action.action)&&view.execution==='ready'&&view.preparation&&view.preparation.phase!=='approval'&&!view.cancellation&&view.run?.id)wake?.(view.run.id);
          return rawReply(missionResponse(data,actor));
        };
        if(action.action==='start') {
          const bodyDigest=createHash('sha256').update(raw).digest('hex');
          const snapshot=await store.conductorSnapshot(caller);
          const existing=snapshot.conductorRuns?.find(item=>item.caller.subject===caller.subject&&item.run.requestId===action.requestId);
          if(existing){
            if(existing.bodyDigest!==bodyDigest)throw new RuntimeFailure('invalid_arguments','This request ID already belongs to a saved mission. Check the original submission.',409);
            return inMissionWorkspace(caller,existing.run.id,async()=>reply(await service.view(caller,existing.run.id)));
          }
          let id:string;
          try{
            const qualified=action.mission.intake?await store.intakeReady(actor,action.mission):undefined;
            const labeled=withoutSuggestionLabels(qualified?.qualification?{...action.mission,intake:{...action.mission.intake,axiomEnabled:action.mission.intake?.axiomEnabled??false,qualificationId:qualified.id,qualification:qualified.qualification}}:action.mission);
            const mission=labeled.intake?.optimization?refreshOptimization(labeled,connectedMcpProviders(snapshot.connections)):labeled;
            const missionInput=localMissionInput(mission);if(qualified?.qualification?.objective)missionInput.missionRequest.objective=stripSuggestionLabels(qualified.qualification.objectiveQuote??qualified.qualification.objective);
            const reservation=await store.conductorBegin(caller,action.requestId,bodyDigest,missionInput,mission,action.revision);
            id=reservation.record.run.id;
          }catch(error){
            // These validation/permission failures occur before an append. Storage
            // uncertainty and errors constructing the saved view retain the ID.
            if(error instanceof RuntimeFailure&&[400,403,409].includes(error.status)&&['invalid_arguments','permission_denied','task_busy'].includes(error.code))return rawReply({error:safeFailure(error),recovery:{submission:{status:'not-started',requestId:action.requestId}}},error.status);
            throw error;
          }
          return inMissionWorkspace(caller,id,async()=>reply(await service.view(caller,id)));
        }
        return inMissionWorkspace(caller,action.runId,async()=>{
        if(action.action==='ask-mission'){
          const claim=await store.conductorQuestion(caller,action.runId,action.commandId,action.message,actor);
          if(claim.acquired){
            try{const answer=await answerQuestion(claim.record,action.message,await store.conductorSnapshot(caller));await store.conductorAnswer(caller,action.runId,action.commandId,answer);}
            catch{await store.conductorAnswer(caller,action.runId,action.commandId);}
          }
          return reply(await service.view(caller,action.runId));
        }
        if(action.action==='configure-conductor')return reply(await service.configure(caller,action.runId,action.commandId,action.revision,action.command,actor));
        if(action.action==='review-learning'){await store.conductorReviewLearning(caller,action.runId,true);return reply(await service.view(caller,action.runId));}
        if(action.action==='reconcile'){await store.conductorReconcile(caller,action.runId,action.reason,actor);await remember(caller,action.runId);await learnAfterMission(store,caller,action.runId,afterReply);return reply(await service.view(caller,action.runId));}
        if(action.action==='cancel'){await store.conductorCancel(caller,action.runId,actor);await remember(caller,action.runId);await learnAfterMission(store,caller,action.runId,afterReply);return reply(await service.view(caller,action.runId));}
        if(action.action==='conclude'){await store.conductorConclude(caller,action.runId,action.status,action.reason,actor);await remember(caller,action.runId);await learnAfterMission(store,caller,action.runId,afterReply);return reply(await service.view(caller,action.runId));}
        if(action.action==='accept-plan'){await store.conductorAcceptPlan(caller,action.runId,action.commandId,action.revision,action.digest,actor);return reply(await service.view(caller,action.runId));}
        if(action.action==='discuss-plan')return reply(await service.discuss(caller,action.runId,action.commandId,action.revision,action.digest,action.message,actor));
        if(action.action==='approve-refinement'){await store.conductorApproveRefinement(caller,action.runId,action.commandId,action.refinementId,actor);return reply(await service.view(caller,action.runId));}
        if(action.action==='ignore-refinements'){await store.conductorIgnoreRefinements(caller,action.runId,action.commandId,actor);return reply(await service.view(caller,action.runId));}
        if(action.action==='clarify-plan'){await store.conductorClarifyPlan(caller,action.runId,action.commandId,action.message,actor);return reply(await service.view(caller,action.runId));}
        if(action.action==='resume-definitions')return reply(await service.resumeDefinitions(caller,action.runId,action.commandId,action.revision,actor));
        if(action.action==='replan'){await store.conductorReplan(caller,action.runId,action.commandId,actor);return reply(await service.view(caller,action.runId));}
        if(action.action==='approve') {if(!administrativeView(actor)){const current=await service.view(caller,action.runId);if(!current.approval||approvalDetails(current.approval.arguments).requiresAdministrator)throw new RuntimeFailure('permission_denied','This task requires administrator review before it can proceed.',403);}await store.conductorApprove(caller,action.runId,action.taskId,action.digest,actor);return reply(await service.view(caller,action.runId));}
        return reply(await service.advance(caller,action.runId,action.commandId));
        });
      });
    }catch(error){return failed(error);}
  }
  return {GET,POST};
}
