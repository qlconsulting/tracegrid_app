import { z } from 'zod';
import { expectedDeliverableSchema, formattedReportSchema } from '../deliverables';
import { browserProvenanceSchema } from '../source-retrieval/contracts';
import { searchTargetsSchema } from '../search-hints';
import { sourceIds, evidenceGovernanceSchema } from '../source-governance';
export { sourceIds } from '../source-governance';
import type { Mission } from '../intelligence-types';
import type { Evidence, ToolGrant } from '../runtime/contracts';
// Wire contract reviewed against StratSight's saved lib/conductor-contract.ts (2026-09-23).
export const PROTOCOL = 'stratsight-conductor-v1' as const;
export const CALLER_APP = 'appaUpTBki7H5VMY1FQ';
export const CALLER_BASE = 'bsefETWqluitbiLBUXL';
export const CALLER_SUBJECT = `app:${CALLER_BASE}:${CALLER_APP}`;
export type Caller = { appId: string; baseId: string; subject: string };

export const featureIds = ['evidence','discovery','reliability','validation','attribution','bias','polarization','temporal','map','regional','signals','visual','risk','recommendations','export'] as const;
const date = z.string().datetime();
const windowDate = z.union([date, z.literal('')]);
export const searchScopeSchema = z.object({ targets:searchTargetsSchema.optional(), mode: z.enum(['all','selected']).default('all'), sources: z.array(z.enum(sourceIds)).max(32).default([]), keywords: z.array(z.string().trim().min(1).max(120)).max(20).optional(), start: windowDate.default(''), end: windowDate.default(''), timeZone: z.string().max(100).default('UTC').refine(value => { try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; } }), output: z.object({ mode: z.enum(['original','translated']), language: z.enum(['en','es','fr','ar']) }).strict().default({mode:'original',language:'en'}) }).strict().superRefine((scope, ctx) => {
  if (scope.mode === 'selected' && !scope.sources.length || new Set(scope.sources).size !== scope.sources.length || scope.start && scope.end && Date.parse(scope.end) < Date.parse(scope.start)) ctx.addIssue({ code:'custom', message:'Invalid source or time scope.' });
});
export const sourceSchema = z.object({ name:z.string().min(1).max(300),text:z.string().min(20).max(60000),kind:z.enum(['text','file','url']),url:z.string().url().regex(/^https?:\/\//i).optional(),resolvedUrl:z.string().url().regex(/^https?:\/\//i).optional(),retrievedAt:date.optional(),extractedAt:date.optional(),publishedAt:date.optional(),mimeType:z.string().max(150).optional(),pageType:z.enum(['article','collection','page','document','text']).optional(),extractionMethod:z.enum(['public-page','document-text','direct-entry','preview-api','tracegrid-browser']).optional(),browserRetrieval:browserProvenanceSchema.optional(),inputPurpose:z.enum(['source-material','mission-request']).optional(),governance:evidenceGovernanceSchema.optional() }).strict().superRefine((source,ctx)=>{if(source.extractionMethod==='tracegrid-browser'&&(!source.browserRetrieval||source.kind!=='url'||!source.url||!source.resolvedUrl||!source.retrievedAt||source.text.length<100)||source.browserRetrieval&&source.extractionMethod!=='tracegrid-browser')ctx.addIssue({code:'custom',message:'Browser extraction requires complete source provenance.'});});
export const inputSchema = z.object({
  // StratSight strips its locally verified receipt before signing the wire body.
  missionRequest:z.object({expectedDeliverable:expectedDeliverableSchema.optional(),text:z.string().trim().min(10).max(16000),objective:z.string().min(3).max(2000).optional(),searchScope:searchScopeSchema.optional(),axiomEnabled:z.boolean(),prompt:z.object({master:z.string().min(1).max(24000),task:z.string().min(1).max(16000),rubric:z.string().min(1).max(16000),model:z.string().min(1).max(300),generatedAt:date}).strict().optional()}).strict(),
  contentSource:sourceSchema,features:z.record(z.boolean()).refine(value=>Object.keys(value).every(key=>(featureIds as readonly string[]).includes(key))&&featureIds.some(key=>key!=='export'&&value[key]),'Select supported analytical features.'),
}).strict();
export type ConductorInput = z.infer<typeof inputSchema>;
const envelope = {protocol:z.literal(PROTOCOL),requestId:z.string().uuid()};
export const requestSchema = z.discriminatedUnion('action',[
  z.object({...envelope,action:z.literal('capabilities')}).strict(),
  z.object({...envelope,action:z.literal('retrieve-source'),url:z.string().min(1).max(2048)}).strict(),
  z.object({...envelope,action:z.literal('submit'),input:inputSchema}).strict(),
  z.object({...envelope,action:z.literal('status'),runId:z.string().min(1).max(160)}).strict(),
]);
const text = z.string().max(64000);
export const artifactsSchema = z.object({system:text.min(1),doctrine:text.min(1),spec:text.min(1),model:z.string().max(300),generatedAt:date,appliedAt:date}).strict();
export const resultSchema = z.object({formattedReport:formattedReportSchema.optional(),summary:text.min(1),sections:z.array(z.object({feature:z.string(),title:z.string(),content:text,evidenceIds:z.array(z.string())})).max(40),evidence:z.array(z.object({id:z.string(),text,sourceUrl:z.string().url().optional(),invocationId:z.string().optional(),agentId:z.string().optional(),taskId:z.string().optional(),governance:evidenceGovernanceSchema.optional()})).max(200),gaps:z.array(z.string()).max(100),qa:z.object({status:z.enum(['passed','needs-review','failed']),reviewedAt:date.optional()}),generatedAt:date});
export const runSchema = z.object({id:z.string().min(1).max(160),requestId:z.string().uuid(),status:z.enum(['accepted','planning','specifying','collecting','validating','consolidating','completed','blocked','failed','conditional','escalated','cancelled','indeterminate']),createdAt:date,updatedAt:date,stages:z.array(z.object({id:z.string(),label:z.string(),status:z.enum(['pending','running','completed','blocked','failed']),detail:z.string().max(4000).optional()})).max(30),agents:z.array(z.object({id:z.string(),name:z.string(),task:text,expertise:z.array(z.string()).max(40),status:z.string(),toolIds:z.array(z.string()).max(100),artifacts:artifactsSchema.optional()})).max(24),blockers:z.array(z.string().max(4000)).max(100),result:resultSchema.optional()}).superRefine((run,ctx)=>{if(run.status==='completed'&&(!run.result||run.result.qa.status!=='passed'||!run.result.qa.reviewedAt))ctx.addIssue({code:'custom',message:'Completed requires a reviewed result.'});});
export type ConductorRun=z.infer<typeof runSchema>;
export const capabilitiesSchema=z.object({protocol:z.literal(PROTOCOL),ready:z.boolean(),tools:z.array(z.object({id:z.string(),connectionId:z.string(),name:z.string(),agentIds:z.array(z.string()),effect:z.enum(['read','write','unknown']),available:z.boolean()})).max(500),blockers:z.array(z.string().max(2000)).max(50)});
export const terminal=(status:ConductorRun['status'])=>['completed','blocked','failed','conditional','escalated','cancelled','indeterminate'].includes(status);
export const concluded=(status:ConductorRun['status'])=>['completed','failed','conditional','escalated','cancelled'].includes(status);
export const planSchema=z.object({tasks:z.array(z.object({agentId:z.string(),toolId:z.string(),task:z.string().min(10).max(3000),sources:z.array(z.enum(sourceIds)).min(1).max(32),duty:z.enum(['search','extract']).optional(),sourceRef:z.string().max(300).optional()}).strict()).max(8),gaps:z.array(z.string().max(2000)).max(30),blockers:z.array(z.string().max(2000)).max(30)}).strict().refine(plan=>plan.tasks.length>0?plan.blockers.length===0:plan.blockers.length>0,'A proposed task plan must place caveats in gaps and leave blockers empty; an empty plan requires a hard blocker.');
export type MissionPlan={tasks:{agentId:string;toolId:string;task:string;sources:typeof sourceIds[number][];duty?:'search'|'extract';sourceRef?:string}[];gaps:string[];blockers:string[]};
export type EvidenceReview={passed:boolean;findings:{evidenceId:string;relevant:boolean;quote:string;sourceUrl:string;sourceCategory:typeof sourceIds[number];publishedAt:string|null;publishedAtQuote:string|null;governance?:z.infer<typeof evidenceGovernanceSchema>}[];issues:string[]};
export type PlanReviewMessage={role:'user'|'conductor';content:string;at:string};
export type InteractiveWorkflow={recoveryActions?:{taskId:string;invocationId:string;at:string;reason:string;nextAction:string}[];searchAgain?:Record<string,number>;toolRetry?:Record<string,number>;searchContinuations?:Record<string,number>;pendingSources?:Record<string,string[]>;claimedSources?:string[];emptySearches?:Record<string,number>;scopeReturns?:string[];supportAgents?:string[];analyticAssignment?:string[];analysisReports?:unknown[];planningContext?:Awaited<ReturnType<typeof import('../combatant-command-sites').readPlanningContext>>;plannerDraft?:MissionPlan;step:'define-conductor'|'plan'|'plan-review'|'define-agents'|'prepare-task'|'collect'|'validate'|'consolidate'|'qa'|'done';index:number;plan?:MissionPlan;planChat?:PlanReviewMessage[];validation?:EvidenceReview;taskId?:string;awaitingApproval?:boolean;awaitingPlanApproval?:boolean;activeCommand?:{id:string;until:string};commands:string[]};
export type MissionLifecycleStatus='Complete'|'Conditional'|'Escalated'|'Failed'|'Blocked'|'Cancelled';
export type StoredRun={governanceVersion?:string;foundationVersion?:string;planningRevisions?:{at:string;actor:string;previousBlockers:string[]}[];lifecycle?:{status:MissionLifecycleStatus;persistedAt:string;completedAt:string|null;workspaceResetAt:string|null;ended:boolean};caller:Caller;bodyDigest:string;input:ConductorInput;run:ConductorRun;deadline:string;token:string;taskIds:string[];toolGrants?:ToolGrant[];workflow?:InteractiveWorkflow;collection?:Evidence[];mission?:Mission;diagnostics?:{agentId:string;phase:string;cognitiveRunId:string;at:string;status:string;output?:unknown;error?:string}[]};
export const MAX_RUN_MS=180000;
export const stages=()=>['specifying','planning','collecting','validating','consolidating','qa'].map(id=>({id,label:({specifying:'Per-run agent definitions',planning:'Authorized collection plan',collecting:'Provider collection',validating:'Evidence validation',consolidating:'QA consolidation and packaging',qa:'QA review and conductor reporting'} as Record<string,string>)[id],status:'pending' as const}));
