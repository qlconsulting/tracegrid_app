import { OFFLINE_INTAKE_METHOD } from './offline-intake';
import { deterministicReadiness, READINESS_METHOD } from './readiness';
import { refinementDigest } from './refinement';
import 'server-only';
import { RuntimeFailure, type Identity } from '../runtime/contracts';
import { requireAccount } from '../runtime/engine';
import { digest } from '../runtime/validation';
import type { AtomicStore } from '../runtime/durable-store';
import type { Journal } from '../runtime/persistence-types';
import type { Mission } from '../intelligence-types';
import { intakeSnapshot } from './qualification';
import { promptArtifactSchema, qualificationSchema, type StoredIntakeOperation } from './contracts';
import { sourceReviewSchema, SOURCE_REVIEW_CONTRACT_VERSION, INTAKE_REVIEW_CONTRACT_VERSION } from './prefill-contracts';
import { sourceSnapshot } from './prefill';
import { matchesIntakeDigest, preparedIntakeDigest } from './receipt';
import { INTAKE_RELEASED_NOTICE, staleIntakeOperation } from './generation-lifecycle';
export function serverReadiness(records:StoredIntakeOperation[],actor:Identity,mission:Mission){const source=records.find(record=>record.id===mission.intake?.sourceReviewId&&record.subject===actor.subject&&record.operation==='source-review'&&record.status==='completed'&&record.sourceReviewContractVersion===SOURCE_REVIEW_CONTRACT_VERSION);return deterministicReadiness(mission,source?.sourceReview);}
export function savedIntakeReview(records:StoredIntakeOperation[],actor:Identity,mission:Mission){const hashes=new Set([digest(intakeSnapshot(mission)),preparedIntakeDigest(mission)]);return records.find(item=>item.subject===actor.subject&&hashes.has(item.preparedDigest??item.digest)&&item.status==='completed'&&item.readinessMethod!==OFFLINE_INTAKE_METHOD&&item.intakeReviewContractVersion===INTAKE_REVIEW_CONTRACT_VERSION&&['review','prompt'].includes(item.operation)&&item.qualification)?.qualification;}
function assertRefinement(records:StoredIntakeOperation[],actor:Identity,mission:Mission){const receipt=mission.intake?.refinementAcceptance,record=records.find(item=>item.id===receipt?.operationId&&item.subject===actor.subject);if(!receipt||!record||record.operation!=='optimize'||record.status!=='completed'||!record.acceptedAt||record.acceptedAt!==receipt.acceptedAt||record.refinedDigest!==receipt.digest||receipt.digest!==refinementDigest(mission))throw new RuntimeFailure('invalid_arguments','Review and accept an optimization proposal for the current intake before execution.',400);}
export function preparationSnapshot(operation:StoredIntakeOperation['operation'],mission:Mission,sourceReviewContractVersion=SOURCE_REVIEW_CONTRACT_VERSION){return operation==='source-review'?{source:sourceSnapshot(mission),sourceReviewContractVersion}:intakeSnapshot(mission);}
export function createIntakeStore(journal:Journal,atomic:AtomicStore){return {
 async intakeBegin(actor:Identity,id:string,operation:StoredIntakeOperation['operation'],mission:Mission){requireAccount(actor);const hash=digest(preparationSnapshot(operation,mission));const preparedHash=operation==='source-review'?hash:preparedIntakeDigest(mission);return atomic<{acquired:boolean;record:StoredIntakeOperation}>('intake-preparation-reserved',state=>{
  const sameId=state.intakeOperations?.find(item=>item.subject===actor.subject&&item.id===id);
  // Recover the exact historical method by ID. A new source contract never rewrites old results.
  if(sameId){const sameHash=operation==='source-review'?digest(sameId.sourceReviewContractVersion===undefined?sourceSnapshot(mission):preparationSnapshot(operation,mission,sameId.sourceReviewContractVersion)):hash;if(sameId.digest!==sameHash||sameId.operation!==operation)throw new RuntimeFailure('invalid_arguments','This intake command ID already belongs to different inputs.',409);return {changed:false,value:{acquired:false,record:sameId}};}
  const matches=(item:StoredIntakeOperation)=>item.subject===actor.subject&&(item.digest===hash||item.preparedDigest===hash||item.preparedDigest===preparedHash)&&item.operation===operation&&(operation!=='qualify'||item.readinessMethod===READINESS_METHOD)&&(operation!=='prompt'||item.status!=='completed'||Boolean(item.prompt)||item.readinessMethod===READINESS_METHOD)&&(operation==='source-review'||item.intakeReviewContractVersion===INTAKE_REVIEW_CONTRACT_VERSION||item.status==='running');
  const now=Date.now(),abandoned=(state.intakeOperations??[]).filter(item=>matches(item)&&staleIntakeOperation(item,state.cognitiveRuns,now));
  for(const item of abandoned){item.status='indeterminate';item.error=INTAKE_RELEASED_NOTICE;}
  // Completed results and live reservations are reused. Blocked, unknown and abandoned attempts are kept as they are; a new attempt gets its own identity.
  const existing=state.intakeOperations?.findLast(item=>matches(item)&&(item.status==='running'||item.status==='completed'&&item.readinessMethod!==OFFLINE_INTAKE_METHOD));if(existing)return {changed:abandoned.length>0,value:{acquired:false,record:existing}};
  const record:StoredIntakeOperation={id,subject:actor.subject,digest:hash,...(operation==='source-review'?{sourceReviewContractVersion:SOURCE_REVIEW_CONTRACT_VERSION}:{intakeReviewContractVersion:INTAKE_REVIEW_CONTRACT_VERSION}),operation,...(operation==='qualify'?{readinessMethod:READINESS_METHOD}:{}),createdAt:new Date().toISOString(),status:'running'};(state.intakeOperations??=[]).push(record);return {value:{acquired:true,record}};
 });},
 async intakeRead(actor:Identity,id:string){requireAccount(actor);const record=(await journal.head()).state.intakeOperations?.find(item=>item.id===id&&item.subject===actor.subject);if(!record)throw new RuntimeFailure('permission_denied','This intake operation is not available to this user.',404);return structuredClone(record);},
 async intakeFinish(actor:Identity,record:StoredIntakeOperation){requireAccount(actor);if(record.sourceReview)record.sourceReview=sourceReviewSchema.parse(record.sourceReview);if(record.qualification)record.qualification=qualificationSchema.parse(record.qualification);if(record.prompt)record.prompt=promptArtifactSchema.parse(record.prompt);return atomic('intake-preparation-completed',state=>{const saved=state.intakeOperations?.find(item=>item.id===record.id&&item.subject===actor.subject);if(!saved||saved.digest!==record.digest||saved.status!=='running')throw new RuntimeFailure('permission_denied','This intake reservation is no longer writable.',409);Object.assign(saved,record);return {value:saved};});},
 async intakeReview(actor:Identity,mission:Mission){requireAccount(actor);return savedIntakeReview((await journal.head()).state.intakeOperations??[],actor,mission);},
 async intakeAcceptRefinement(actor:Identity,id:string,mission:Mission){requireAccount(actor);return atomic('intake-refinement-accepted',state=>{const record=state.intakeOperations?.find(item=>item.id===id&&item.subject===actor.subject);const hash=refinementDigest(mission);if(!record||record.operation!=='optimize'||record.status!=='completed'||!record.qualification?.ready||!record.prompt||record.refinedDigest!==hash)throw new RuntimeFailure('invalid_arguments','This proposal changed or is unavailable. Generate and review the current intake again.',409);if(!record.acceptedAt)record.acceptedAt=new Date().toISOString();return {value:{operationId:record.id,digest:hash,acceptedAt:record.acceptedAt}};});},
 async intakeRefinementReady(actor:Identity,mission:Mission){requireAccount(actor);if(!mission.intake?.optimization)return;const state=(await journal.head()).state;assertRefinement(state.intakeOperations??[],actor,mission);},
 async intakeQualification(actor:Identity,mission:Mission){requireAccount(actor);return serverReadiness((await journal.head()).state.intakeOperations??[],actor,mission);},
 async intakeReady(actor:Identity,mission:Mission){requireAccount(actor);const state=(await journal.head()).state;
  if(mission.intake?.optimization){assertRefinement(state.intakeOperations??[],actor,mission);const accepted=state.intakeOperations!.find(item=>item.id===mission.intake!.refinementAcceptance!.operationId&&item.subject===actor.subject)!;
   if(accepted.intakeReviewContractVersion!==INTAKE_REVIEW_CONTRACT_VERSION||!accepted.qualification?.ready||accepted.qualification.count<3||!accepted.qualification.objective||!accepted.prompt)throw new RuntimeFailure('invalid_arguments','The accepted proposal needs a current review with a grounded objective and three context cues.',409);
   if(mission.intake.prompt&&digest(accepted.prompt)!==digest(mission.intake.prompt))throw new RuntimeFailure('invalid_arguments','The prompt changed after acceptance. Review the current proposal.',409);return accepted;
  }
  const record=state.intakeOperations?.find(item=>item.id===mission.intake?.qualificationId&&item.subject===actor.subject);
  if(!record||record.intakeReviewContractVersion!==INTAKE_REVIEW_CONTRACT_VERSION||!['qualify','review','prompt'].includes(record.operation)||record.operation==='qualify'&&(record.readinessMethod!==READINESS_METHOD||!serverReadiness(state.intakeOperations??[],actor,mission).ready)||record.status!=='completed'||!record.qualification?.ready||!matchesIntakeDigest(record.preparedDigest??record.digest,mission))throw new RuntimeFailure('invalid_arguments','Review the current mission objective and ground at least 3 of Who, What, When, Where and Why before continuing.',400);
  if(mission.intake?.axiomEnabled&&(!record.prompt||digest(record.prompt)!==digest(mission.intake.prompt)))throw new RuntimeFailure('invalid_arguments','Generate an AxiomForge prompt for the current inputs, or review the current request to continue without a prompt.',400);
  return record;
 },
};}
