import 'server-only';
import type { Commit, Completion, Journal } from '../runtime/persistence-types';
import { readCompletionBatch } from './clickhouse-sidecar';
import { clickhouseSqlTarget } from './device-telemetry';

const IDENTIFIER = /^[A-Za-z0-9:_-]{1,200}$/;

function clock(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString().slice(0, 19).replace('T', ' ');
}

function completionRow(completion: Completion): { invocation_id: string; mission_id: string; collected_at: string; payload: string } | null {
  const invocationId = completion.invocation?.id ?? '';
  const missionId = completion.invocation?.missionId ?? '';
  if (!IDENTIFIER.test(invocationId) || !IDENTIFIER.test(missionId)) return null;
  const payload = JSON.stringify(completion);
  if (payload.length > 200_000) return null;
  const collected = clock(completion.invocation.finishedAt) ?? clock(completion.evidence[0]?.collectedAt) ?? clock(new Date().toISOString());
  if (!collected) return null;
  return { invocation_id: invocationId, mission_id: missionId, collected_at: collected, payload };
}

function authorization(user: string, password: string): string {
  const bytes = new TextEncoder().encode(`${user}:${password}`);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `Basic ${btoa(binary)}`;
}

async function insertCompletion(commit: Commit, env: Record<string, string | undefined>, send: typeof fetch): Promise<void> {
  const completion = commit.completion;
  if (!completion) return;
  const row = completionRow(completion);
  const target = clickhouseSqlTarget(env);
  if (!row || !target) return;
  const response = await send(target.origin, {
    method: 'POST',
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(800),
    headers: {
      Authorization: authorization(target.user, target.password),
      'Content-Type': 'text/plain; charset=utf-8',
    },
    body: `INSERT INTO geo_streams.completions FORMAT JSONEachRow\n${JSON.stringify(row)}`,
  });
  await response.arrayBuffer().catch(() => undefined);
}

/** Copies one completion after the journal append has succeeded, and serves that same object on the next read. */
export function withCompletionCopy(journal: Journal, env: Record<string, string | undefined> = process.env, send: typeof fetch = fetch): Journal {
  return {
    head: () => journal.head(),
    ...(journal.settle ? { settle: () => journal.settle!() } : {}),
    ...(journal.committed ? { committed: (version: number) => journal.committed!(version) } : {}),
    async completions(invocationId, scope) {
      const batch = await readCompletionBatch({ invocationId, missionId: invocationId ? undefined : scope?.missionId }, { env, fetch: send });
      return batch ?? journal.completions(invocationId, scope);
    },
    async append(commit, operation, entityKey) {
      await journal.append(commit, operation, entityKey);
      queueMicrotask(() => { void insertCompletion(commit, env, send).catch(() => undefined); });
    },
  };
}
