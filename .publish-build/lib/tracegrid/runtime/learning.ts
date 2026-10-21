import type { MissionAgentKnowledge } from '../mission-agent-knowledge';
import { digest } from './validation';
import { RuntimeFailure, type TaskContext } from './contracts';
import { sanitize } from './sanitize';
import type { RuntimeState } from './persistence-types';
export const CONDUCTOR_ID = 'a1';
export const LEARNING_REVISION_REQUIRED = 'Review related failures and save a substantive revision addressing every failure key before running.';
export type MethodRevision = { approach: string; steps: string[]; validation: string[]; revisionReason: string; addressesFailures: string[] };
export type Methodology = MethodRevision & { family: string; contract: unknown; configurationDigest: string; parameterShape: unknown };
export type LearningEntry = { key: string; agentId: string; sourceAgentId: string; outcome: 'success' | 'failure'; method: Methodology; runId: string; taskId: string; missionId: string; recordedAt: string; result: string; lesson: string; status: string };
export type LearningFailurePolicy = 'enforce' | 'owner-discussion' | 'intake-preparation';
export type LearningReview = { failurePolicy?:Exclude<LearningFailurePolicy,'enforce'>;deferred?:typeof LEARNING_DEFERRAL;scope?:'agent'|'all-agents';conductorReview?:{id:string;reviewedAt:string;repositoryDigest:string};agentId: string; reviewedAt: string; successCount: number; failureCount: number; repositoryDigest: string; methodKey: string; reusedSuccessKey: string | null; matchedFailureKeys: string[]; relevantSuccesses: LearningEntry[]; relevantFailures: LearningEntry[] };
export type CognitiveRun = { knowledge?: MissionAgentKnowledge; id: string; subject: string; agentId: string; missionId: string; status: 'running' | 'succeeded' | 'failed' | 'indeterminate'; startedAt: string; leaseExpiresAt?: string; recovery?: { at: string; administrator: string; reason: string }; finishedAt?: string; method: Methodology; review: LearningReview; error?: string };
export interface LearningRepository { agentIds: readonly string[]; read(agentId: string, outcome: 'success' | 'failure', signal?:AbortSignal): Promise<LearningEntry[]>; append(entry: LearningEntry): Promise<void>; deferredPublication?: boolean }
export function methodKey(method: Methodology) {
  const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>[key,canonical(item)])) : value;
  const normalize = (text: string) => text.trim().replace(/\s+/g,' ').toLowerCase();
  const { revisionReason: _reason, addressesFailures: _failures, ...procedure } = method;
  return digest(canonical({ ...procedure, approach: normalize(procedure.approach), steps: procedure.steps.map(normalize), validation: procedure.validation.map(normalize) }));
}
function shape(value: unknown): unknown {
  if(Array.isArray(value)) return {type:'array',items:[...new Set(value.map(item=>JSON.stringify(shape(item))))].sort()};
  if(value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>[key,shape(item)]));
  return value === null ? 'null' : typeof value;
}
export function configurationDigest(configuration: Record<string,unknown>) { const { learningMethod: _method, ...context }=configuration; return digest(context); }
export function toolMethod(context: TaskContext): Methodology {
  const custom=context.task.methodology;
  return { family:`tool:${context.connection.id}:${context.tool.remoteName}`, approach:custom?.approach ?? `Execute the reviewed ${context.tool.title} contract`, steps:custom?.steps ?? ["Review this agent's success and failure tables",'Validate task scope, permission and input contract',`Invoke ${context.tool.remoteName} using validated arguments`,'Sanitize the result and hand evidence to validation'], validation:custom?.validation ?? ['Provider reports completion','Persist result, provenance and QA handoff; factual validation remains pending'], contract:{schema:context.tool.schemaDigest,api:context.tool.api??null,transport:context.connection.transport,effect:context.tool.effect,endpoint:context.connection.endpoint}, configurationDigest:context.agent.configurationDigest??digest({}),parameterShape:shape(context.task.arguments),revisionReason:custom?.revisionReason??'',addressesFailures:custom?.addressesFailures??[] };
}
export function conductorMethod(method:Methodology, sourceAgentId:string, configuration=digest({})):Methodology {
  return {...method,family:`assignment:${sourceAgentId}:${method.family}`,approach:`Task ${sourceAgentId}: ${method.approach}`,steps:['Review all agent outcomes before tasking',`Assign this scoped operation to ${sourceAgentId}`,...method.steps,'Review downstream completion and retain tasking lessons'],configurationDigest:digest([configuration,method.configurationDigest])};
}
export async function readAllLearningPages(load:(cursor:number)=>Promise<{cursor:number;entry:LearningEntry}[]>,signal?:AbortSignal) {
  const entries:LearningEntry[]=[];let cursor=0;
  for(;;){signal?.throwIfAborted();const page=await load(cursor);signal?.throwIfAborted();entries.push(...page.map(item=>item.entry));if(page.length<100)return entries;const next=page.at(-1)!.cursor;if(!Number.isSafeInteger(next)||next<=cursor)throw new RuntimeFailure('learning_unavailable','Learning pagination did not advance.',503);cursor=next;}
}
export async function readLearningScope(repository:LearningRepository,agentId:string,scope:'agent'|'all-agents'='all-agents',signal?:AbortSignal){
  if(!repository.agentIds.includes(agentId))throw new RuntimeFailure('learning_unavailable',"The assigned agent's learning tables are not provisioned. Execution is blocked.",503);
  const success:LearningEntry[]=[],failure:LearningEntry[]=[];
  try{for(const id of agentId===CONDUCTOR_ID&&scope==='all-agents'?repository.agentIds:[agentId]){signal?.throwIfAborted();success.push(...await repository.read(id,'success',signal));signal?.throwIfAborted();failure.push(...await repository.read(id,'failure',signal));signal?.throwIfAborted();}}
  catch{throw new RuntimeFailure('learning_unavailable','Both learning tables must be readable in full before execution. No tool was dispatched.',503);}
  return {success,failure};
}
export async function reviewMethod(repository:LearningRepository,agentId:string,method:Methodology,scope:'agent'|'all-agents'='all-agents',failurePolicy:LearningFailurePolicy='enforce'):Promise<LearningReview>{
  const {success,failure}=await readLearningScope(repository,agentId,scope);const key=methodKey(method);
  const relevantSuccesses=success.filter(entry=>entry.method.family===method.family),relevantFailures=failure.filter(entry=>entry.method.family===method.family);
  // The caller must prove the matching owner reservation. Preparation is not mission execution.
  const advisory=agentId===CONDUCTOR_ID&&(failurePolicy==='owner-discussion'&&method.family==='conductor:plan-review'||failurePolicy==='intake-preparation'&&['intake:review','intake:cues','intake:source-review','intake:prompt'].includes(method.family));
  if(!advisory&&relevantFailures.some(entry=>entry.key===key))throw new RuntimeFailure('learning_conflict','This method has a documented failure. Change the procedure, contract or configuration and document how the revision addresses it.',409);
  if(!advisory&&relevantFailures.length&&(!method.revisionReason.trim()||relevantFailures.some(entry=>!method.addressesFailures.includes(entry.key))))throw new RuntimeFailure('learning_conflict',LEARNING_REVISION_REQUIRED,409);
  return {...(advisory?{failurePolicy:failurePolicy as Exclude<LearningFailurePolicy,'enforce'>}:{}),scope:agentId===CONDUCTOR_ID?scope:'agent',agentId,reviewedAt:new Date().toISOString(),successCount:success.length,failureCount:failure.length,repositoryDigest:digest({success:success.map(entry=>[entry.agentId,entry.key]),failure:failure.map(entry=>[entry.agentId,entry.key])}),methodKey:key,reusedSuccessKey:relevantSuccesses.find(entry=>entry.key===key)?.key??null,matchedFailureKeys:relevantFailures.map(entry=>entry.key),relevantSuccesses:agentId===CONDUCTOR_ID?success:relevantSuccesses,relevantFailures:agentId===CONDUCTOR_ID?failure:relevantFailures};
}
/** Learning stays off until the mission ends. Intake, source retrieval, planning, every mission stage and tool execution neither read nor save it; their outcomes wait in the journal with this receipt and are saved when the mission ends, followed by learning for all agents. The stored value predates this policy and stays unchanged so saved receipts keep matching. */
export const LEARNING_DEFERRAL = 'mission-execution' as const;
export const POST_MISSION_LEARNING = 'Learning for all agents runs after the mission ends.';
export function deferredLearningReview(agentId:string,method:Methodology):LearningReview {return {deferred:LEARNING_DEFERRAL,scope:'agent',agentId,reviewedAt:'',successCount:0,failureCount:0,repositoryDigest:'',methodKey:methodKey(method),reusedSuccessKey:null,matchedFailureKeys:[],relevantSuccesses:[],relevantFailures:[]};}
/** The run or invocation that produced an outcome records whether learning had started. */
export function deferredOutcome(state:RuntimeState,entry:LearningEntry){return Boolean(state.cognitiveRuns?.find(run=>run.id===entry.runId)?.review.deferred||state.invocations.find(item=>item.id===entry.runId)?.learningReview?.deferred);}
/** A deferred intake outcome belongs to the user whose intake run produced it. Intake runs record the account subject; mission handlers act as `tracegrid-user:<account subject>`. */
export function deferredIntakeEntry(runs:readonly CognitiveRun[]|undefined,entry:LearningEntry,subject:string){const account=subject.replace(/^tracegrid-user:/,'');return entry.missionId.startsWith('intake:')&&Boolean(runs?.some(run=>run.id===entry.runId&&run.subject===account&&run.missionId===entry.missionId));}
/** Mission and intake handlers may save only their caller's outcomes: those of the caller's missions and source retrievals, and the caller's own intake outcomes once one of its missions has ended. */
export function machinePublication(state:RuntimeState,entry:LearningEntry,subject:string){
  const mission=state.conductorRuns?.find(item=>item.run.id===entry.missionId&&item.caller.subject===subject);
  const retrieval=state.sourceRetrievals?.find(item=>item.id===entry.missionId&&item.caller.subject===subject);
  const ended=state.conductorRuns?.some(item=>item.caller.subject===subject&&item.lifecycle?.ended);
  return Boolean(mission&&(entry.agentId===CONDUCTOR_ID||mission.run.agents.some(agent=>agent.id===entry.agentId))||retrieval?.agentIds.includes(entry.agentId)||ended&&deferredIntakeEntry(state.cognitiveRuns,entry,subject));
}
export function reviewReceipt(review:LearningReview):LearningReview {return {...review,relevantSuccesses:[],relevantFailures:[]};}
export function learningEntry(input:{agentId:string;sourceAgentId?:string;method:Methodology;runId:string;taskId:string;missionId:string;status:string;result:string}):LearningEntry{
  const success=input.status==='succeeded';return {...input,sourceAgentId:input.sourceAgentId??input.agentId,key:methodKey(input.method),outcome:success?'success':'failure',recordedAt:new Date().toISOString(),result:String(sanitize(input.result)).slice(0,4000),lesson:success?'This procedure completed under the recorded contract and configuration. Reuse for compatible tasks; execution success does not prove factual accuracy.':input.sourceAgentId?'Reassess task scope, agent capabilities, prerequisites and the downstream error before repeating this assignment. Outcome alone does not establish the cause.':'Address the recorded failure condition and document a substantive revision before another attempt.'};
}
