import { createHash } from 'node:crypto';
import type { AtomicStore } from '../runtime/durable-store';
import { RuntimeFailure, type Identity } from '../runtime/contracts';
import { traceGridCaller } from './auth';
import type { Caller } from './contracts';
import { ownedRun } from './store';
import { acceptedPlan } from './plan-review';
export type MissionQuestion={id:string;digest:string;question:string;at:string;status:'pending'|'completed'|'indeterminate';answer?:string};
export function createMissionQuestionStore(atomic:AtomicStore){
  return {
    async conductorQuestion(caller:Caller,id:string,commandId:string,question:string,actor:Identity){
      if(traceGridCaller(actor).subject!==caller.subject)throw new RuntimeFailure('permission_denied','Only the mission owner may ask about this mission.',403);
      if(!question.trim()||question.length>2000)throw new RuntimeFailure('invalid_arguments','Use a question between 1 and 2,000 characters.',400);
      const digest=createHash('sha256').update(question).digest('hex');
      return atomic('conductor.question',state=>{
        const record=ownedRun(state,caller,id);if(!acceptedPlan(record))throw new RuntimeFailure('approval_required','Use plan discussion until the collection plan is accepted.',409);
        const questions=record.questions??=[];
        const existing=questions.find(item=>item.id===commandId);
        if(existing){if(existing.digest!==digest)throw new RuntimeFailure('invalid_arguments','This question ID already has different content.',409);return {changed:false,value:{acquired:false,record}};}
        if(questions.some(item=>item.status!=='completed'&&item.digest===digest))return {changed:false,value:{acquired:false,record}};
        if(questions.length>=100)throw new RuntimeFailure('invalid_arguments','This mission has reached its saved question limit.',409);
        const at=new Date().toISOString();questions.push({id:commandId,digest,question,at,status:'pending'});record.run.updatedAt=at;
        return {changed:true,value:{acquired:true,record}};
      });
    },
    async conductorAnswer(caller:Caller,id:string,commandId:string,answer?:string){
      return atomic('conductor.answer',state=>{
        const record=ownedRun(state,caller,id),question=record.questions?.find(item=>item.id===commandId);
        if(!question)throw new RuntimeFailure('invalid_arguments','The saved question is unavailable.',409);
        if(question.status!=='pending')return {changed:false,value:record};
        question.status=answer?'completed':'indeterminate';if(answer)question.answer=answer.slice(0,4000);record.run.updatedAt=new Date().toISOString();
        return {changed:true,value:record};
      });
    },
  };
}
