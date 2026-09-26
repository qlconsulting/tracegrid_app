import 'server-only';
import { RuntimeFailure, type Identity } from '../runtime/contracts';
import { requireAdministrator } from '../runtime/engine';
import { digest } from '../runtime/validation';
import type { AtomicStore } from '../runtime/durable-store';
import type { Journal } from '../runtime/persistence-types';
import type { Mission } from '../intelligence-types';
import { intakeSnapshot } from './qualification';
import { promptArtifactSchema, qualificationSchema, type StoredIntakeOperation } from './contracts';
import { sourceReviewSchema, SOURCE_REVIEW_CONTRACT_VERSION, INTAKE_REVIEW_CONTRACT_VERSION } from './prefill-contracts';
import { sourceSnapshot } from './prefill';
import { matchesIntakeDigest, preparedIntakeDigest } from './receipt';
export function preparationSnapshot(operation:StoredIntakeOperation['operation'],mission:Mission,sourceReviewContractVersion=SOURCE_REVIEW_CONTRACT_VERSION){return operation==='source-review'?{source:sourceSnapshot(mission),sourceReviewContractVersion}:intakeSnapshot(mission);}
export function createIntakeStore(journal:Journal,atomic:AtomicStore){return {
 async intakeBegin(actor:Identity,id:string,operation:StoredIntakeOperation['operation'],mission:Mission){requireAdministrator(actor);const hash=digest(preparationSnapshot(operation,mission));const preparedHash=operation==='source-review'?hash:preparedIntakeDigest(mission);return atomic<{acquired:boolean;record:StoredIntakeOperation}>('intake-preparation-reserved',state=>{
  const sameId=state.intakeOperations?.find(item=>item.subject===actor.subject&&item.id===id);
  // Recover the exact historical method by ID. A new source contract never rewrites old results.
  if(sameId){const sameHash=operation==='source-review'?digest(sameId.sourceReviewContractVersion===undefined?sourceSnapshot(mission):preparationSnapshot(operation,mission,sameId.sourceReviewContractVersion)):hash;if(sameId.digest!==sameHash||sameId.operation!==operation)throw new RuntimeFailure('invalid_arguments','This intake command ID already belongs to different inputs.',409);return {changed:false,value:{acquired:false,record:sameId}};}
  const existing=state.intakeOperations?.findLast(item=>item.subject===actor.subject&&(item.digest===hash||item.preparedDigest===hash||item.preparedDigest===preparedHash)&&item.operation===operation&&(operation==='source-review'||item.intakeReviewContractVersion===INTAKE_REVIEW_CONTRACT_VERSION)&&item.status!=='blocked');if(existing)return {changed:false,value:{acquired:false,record:existing}};
  const record:StoredIntakeOperation={id,subject:actor.subject,digest:hash,...(operation==='source-review'?{sourceReviewContractVersion:SOURCE_REVIEW_CONTRACT_VERSION}:{intakeReviewContractVersion:INTAKE_REVIEW_CONTRACT_VERSION}),operation,createdAt:new Date().toISOString(),status:'running'};(state.intakeOperations??=[]).push(record);return {value:{acquired:true,record}};
 });},
 async intakeRead(actor:Identity,id:string){requireAdministrator(actor);const record=(await journal.head()).state.intakeOperations?.find(item=>item.id===id&&item.subject===actor.subject);if(!record)throw new RuntimeFailure('permission_denied','This intake operation is not available to this user.',404);return structuredClone(record);},
 async intakeFinish(actor:Identity,record:StoredIntakeOperation){requireAdministrator(actor);if(record.sourceReview)record.sourceReview=sourceReviewSchema.parse(record.sourceReview);if(record.qualification)record.qualification=qualificationSchema.parse(record.qualification);if(record.prompt)record.prompt=promptArtifactSchema.parse(record.prompt);return atomic('intake-preparation-completed',state=>{const saved=state.intakeOperations?.find(item=>item.id===record.id&&item.subject===actor.subject);if(!saved||saved.digest!==record.digest||saved.status!=='running')throw new RuntimeFailure('permission_denied','This intake reservation is no longer writable.',409);Object.assign(saved,record);return {value:saved};});},
 async intakeReview(actor:Identity,mission:Mission){requireAdministrator(actor);const hashes=new Set([digest(intakeSnapshot(mission)),preparedIntakeDigest(mission)]);return (await journal.head()).state.intakeOperations?.find(item=>item.subject===actor.subject&&hashes.has(item.preparedDigest??item.digest)&&item.status==='completed'&&item.intakeReviewContractVersion===INTAKE_REVIEW_CONTRACT_VERSION&&['review','prompt'].includes(item.operation)&&item.qualification)?.qualification;},
 async intakeReady(actor:Identity,mission:Mission){requireAdministrator(actor);const state=(await journal.head()).state;const record=state.intakeOperations?.find(item=>item.id===mission.intake?.qualificationId&&item.subject===actor.subject);
  if(!record||!['review','prompt'].includes(record.operation)||record.status!=='completed'||!record.qualification?.ready||!matchesIntakeDigest(record.preparedDigest??record.digest,mission))throw new RuntimeFailure('invalid_arguments','Review the current mission objective and ground at least 3 of Who, What, When, Where and Why before continuing.',400);
  if(mission.intake?.axiomEnabled&&(!record.prompt||digest(record.prompt)!==digest(mission.intake.prompt)))throw new RuntimeFailure('invalid_arguments','Generate an AxiomForge prompt for the current inputs, or review the current request to continue without a prompt.',400);
  return record;
 },
};}
