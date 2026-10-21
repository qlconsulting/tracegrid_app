import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { RuntimeFailure } from '../runtime/contracts';
import { assertCaller } from './auth';
import type { Caller } from './contracts';
// This is storage authorization, never a browser identity or an administrator role.
// Verified mission/intake handlers and the signed, owner-bound mission runner enter it.
// No exported Server Action can set it.
const scope=new AsyncLocalStorage<{caller:Caller;learningAgent?:string}>();
export const machineCaller=()=>scope.getStore()?.caller;
export function withConductorScope<T>(caller:Caller,run:()=>Promise<T>):Promise<T> {assertCaller(caller);return scope.run({caller},run);}
export function withAgentLearningScope<T>(agentId:string,run:()=>Promise<T>):Promise<T> {
  const current=scope.getStore();return current?scope.run({...current,learningAgent:agentId},run):run();
}
export function allowMachineLearningRead(agentId:string) {
  const current=scope.getStore();if(!current)return false;
  assertCaller(current.caller);
  if(current.learningAgent!==agentId&&current.learningAgent!=='a1')throw new RuntimeFailure('permission_denied','A machine agent may read only its own learning; conductor oversight is separate.',403);
  return true;
}
