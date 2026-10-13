import { TEABLE_BUDGET_PATH, teableBudgetSignature } from '../intelligence/teable-budget-auth';
import { MISSION_RUNNER_PATH, missionRunnerOrigin, runnerSignature } from './runner-auth';

type ScheduledHandoff = {
  name: 'mission-sweep' | 'teable-budget-drain';
  path: string;
  body: string;
  accepted: number;
  sign: (body: string, timestamp: string, secret: string) => string;
};

export type ScheduledHandoffResult = { name: ScheduledHandoff['name']; outcome: 'accepted' | 'unconfigured' | 'failed' | `http-${number}` };

export const SCHEDULED_HANDOFFS: readonly ScheduledHandoff[] = [
  { name: 'mission-sweep', path: MISSION_RUNNER_PATH, body: JSON.stringify({ action: 'sweep' }), accepted: 202, sign: runnerSignature },
  { name: 'teable-budget-drain', path: TEABLE_BUDGET_PATH, body: '{"action":"drain"}', accepted: 204, sign: teableBudgetSignature },
];

export function scheduledHandoffRequest(handoff: ScheduledHandoff, origin: string, secret: string, now = Date.now()): Request {
  const timestamp = String(now);
  return new Request(new URL(handoff.path, origin), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-tracegrid-time': timestamp, 'x-tracegrid-signature': handoff.sign(handoff.body, timestamp, secret) },
    body: handoff.body,
  });
}

/** Runs on the Worker's minute trigger. Missing configuration sends nothing, so queued work waits for a later run. */
export async function runScheduledHandoffs(send: (request: Request) => Promise<Response>, env: { TEABLE_APP_TOKEN?: string; URL?: string }, now = Date.now()): Promise<ScheduledHandoffResult[]> {
  let origin = '';
  try { origin = env.URL ? missionRunnerOrigin({ URL: env.URL }) : ''; } catch { origin = ''; }
  const secret = env.TEABLE_APP_TOKEN;
  if (!secret || !origin) return SCHEDULED_HANDOFFS.map(handoff => ({ name: handoff.name, outcome: 'unconfigured' }));
  return Promise.all(SCHEDULED_HANDOFFS.map(async (handoff): Promise<ScheduledHandoffResult> => {
    try {
      const response = await send(scheduledHandoffRequest(handoff, origin, secret, now));
      return { name: handoff.name, outcome: response.status === handoff.accepted ? 'accepted' : `http-${response.status}` };
    } catch {
      return { name: handoff.name, outcome: 'failed' };
    }
  }));
}
