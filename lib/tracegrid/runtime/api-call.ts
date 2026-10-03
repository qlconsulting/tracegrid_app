import 'server-only';
import { randomUUID } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { RuntimeFailure, type Connection, type DispatchContext, type ToolDefinition } from './contracts';
import { configuredDispatchCoordinator, dispatchOutcome, type DispatchCoordinator } from './dispatch-coordination';

export const API_CALL_NOT_RECORDED = 'NoCodeBackend did not record this API call, so nothing was sent.';

export { latestOpenAiGpt } from './teable-model';

/**
 * Records one outbound API call in NoCodeBackend before it is sent.
 * Unit tests skip the live database unless they pass a coordinator.
 * A missing or unreachable database does not send the call.
 */
export async function withApiCoordination<T>(providerId: string, operation: string, run: () => Promise<T>, options: { signal?: AbortSignal; coordinator?: DispatchCoordinator | null } = {}): Promise<T> {
  if (process.env.NODE_TEST_CONTEXT && options.coordinator === undefined) return run();
  const coordinator = options.coordinator === undefined ? configuredDispatchCoordinator() : options.coordinator;
  if (!coordinator) throw new RuntimeFailure('unavailable', 'NoCodeBackend is not configured for API calls, so nothing was sent.', 503);
  const signal = options.signal ?? AbortSignal.timeout(60_000);
  const connection = { id: providerId.slice(0, 128), providerId: providerId.slice(0, 64), kind: 'api', revision: 1 } as Connection;
  const tool = { schemaDigest: operation.slice(0, 128) } as ToolDefinition;
  const dispatch: DispatchContext = { invocationId: randomUUID(), missionId: 'api-call', taskId: operation.slice(0, 128), agentId: 'api-call', ownerId: 'api-call', deadlineAt: Date.now() + 60_000 };
  const lease = await coordinator.acquire({ connection, tool, dispatch, signal });
  if (!lease) throw new RuntimeFailure('unavailable', API_CALL_NOT_RECORDED, 503);
  try {
    const result = await run();
    await coordinator.release(lease, { outcome: 'succeeded' });
    return result;
  } catch (error) {
    await coordinator.release(lease, dispatchOutcome(error));
    throw error;
  }
}

export function coordinatedFetch(providerId: string, operation: string): typeof fetch {
  return (input, init) => withApiCoordination(providerId, operation, () => fetch(input, init), { signal: init?.signal ?? undefined });
}

export function intelligenceClient(baseURL: string | undefined, apiKey: string | undefined, timeout: number) {
  return new Anthropic({ baseURL, apiKey, maxRetries: 0, timeout, fetch: coordinatedFetch('tracegrid-intelligence', 'completion') });
}
