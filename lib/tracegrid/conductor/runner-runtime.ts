import 'server-only';
import { randomUUID } from 'node:crypto';
import { durableStore, externalAdapters } from '../runtime/bootstrap';
import { findEnabledListedUser, findEnabledListedUserById } from '../runtime/listed-user';
import { conductorClients } from './clients';
import { createInteractiveConductor } from './interactive';
import { createMissionRunner } from './background-runner';
import { runtimeCredentialReady } from './tool-exhaustion';
import { MISSION_RUNNER_PATH, missionRunnerOrigin, runnerSignature } from './runner-auth';

export const missionRunner = createMissionRunner({ store: durableStore, service: createInteractiveConductor({ store: durableStore, clients: conductorClients, adapters: externalAdapters, credentialReady: runtimeCredentialReady() }), lookupOwner: findEnabledListedUser, lookupOwnerById: findEnabledListedUserById, ready:()=>conductorClients.blockers().length===0 });
export async function queueMissionStep(runId: string) {
  const secret = process.env.TEABLE_APP_TOKEN;
  if (!secret) throw new Error('Mission runner credential is unavailable.');
  const body = JSON.stringify({ action: 'step', runId, commandId: randomUUID() }), timestamp = String(Date.now());
  const path=process.env.NETLIFY==='true'||process.env.AWS_LAMBDA_FUNCTION_NAME?'/.netlify/functions/mission-step-background':MISSION_RUNNER_PATH;
  const response = await fetch(`${missionRunnerOrigin()}${path}`, {
    method: 'POST', cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(12000), body,
    headers: { 'content-type': 'application/json', 'x-tracegrid-time': timestamp, 'x-tracegrid-signature': runnerSignature(body, timestamp, secret) },
  });
  if (response.status !== 202) throw new Error('Mission continuation was not acknowledged.');
}
export async function continueMission(runId: string, commandId: string) {
  try { if (await missionRunner.step(runId, commandId)) await queueMissionStep(runId); }
  catch { console.error('[TraceGrid mission runner] Step or handoff needs a saved-status check.'); }
  // The schedule can reclaim an idle step after a lost handoff. Active or uncertain operations stay fenced.
}
