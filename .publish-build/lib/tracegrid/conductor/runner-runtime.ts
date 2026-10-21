import 'server-only';
import { randomUUID } from 'node:crypto';
import { durableStore, externalAdapters } from '../runtime/bootstrap';
import { findEnabledListedUser, findEnabledListedUserById } from '../runtime/listed-user';
import { conductorClients } from './clients';
import { createInteractiveConductor } from './interactive';
import { createMissionRunner, driveSteps } from './background-runner';
import { runtimeCredentialReady } from './tool-exhaustion';
import { MISSION_RUNNER_PATH, missionRunnerOrigin, runnerSignature } from './runner-auth';

const LOCAL_RUNS = Symbol.for('tracegrid.local-mission-runs');
/** Missions this server has woken, stepped or driven. The `next dev` sweep continues only these, never a mission started elsewhere. */
export function localMissionRuns(): Set<string> {
  const holder = globalThis as typeof globalThis & { [LOCAL_RUNS]?: Set<string> };
  return holder[LOCAL_RUNS] ??= new Set();
}
export const missionRunner = createMissionRunner({ store: durableStore, service: createInteractiveConductor({ store: durableStore, clients: conductorClients, adapters: externalAdapters, credentialReady: runtimeCredentialReady() }), lookupOwner: findEnabledListedUser, lookupOwnerById: findEnabledListedUserById, ready:()=>conductorClients.blockers().length===0 });
// Cloudflare ends waitUntil work 30 s after a response, mid model call, so there the minute sweep drives steps in connected requests instead.
export const onCloudflareWorkers = () => typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
function signedRunnerRequest(command: object, timeout: number) {
  const secret = process.env.TEABLE_APP_TOKEN;
  if (!secret) throw new Error('Mission runner credential is unavailable.');
  const body = JSON.stringify(command), timestamp = String(Date.now());
  return fetch(`${missionRunnerOrigin()}${MISSION_RUNNER_PATH}`, {
    method: 'POST', cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(timeout), body,
    headers: { 'content-type': 'application/json', 'x-tracegrid-time': timestamp, 'x-tracegrid-signature': runnerSignature(body, timestamp, secret) },
  });
}
export async function requestMissionDrive(runId: string) {
  const response = await signedRunnerRequest({ action: 'drive', runId }, 880000);
  if (response.status !== 204) throw new Error('Mission drive was not completed.');
}
export async function driveMission(runId: string) {
  localMissionRuns().add(runId);
  try { await driveSteps(commandId => missionRunner.step(runId, commandId)); }
  catch { console.error('[TraceGrid mission runner] Step needs a saved-status check.'); }
}
export async function queueMissionStep(runId: string) {
  if (onCloudflareWorkers()) return;
  localMissionRuns().add(runId);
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
  localMissionRuns().add(runId);
  try { if (await missionRunner.step(runId, commandId)) await queueMissionStep(runId); }
  catch { console.error('[TraceGrid mission runner] Step or handoff needs a saved-status check.'); }
  // The schedule can reclaim an idle step after a lost handoff. Active or uncertain operations stay fenced.
}
