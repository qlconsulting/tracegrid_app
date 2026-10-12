import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { deadline } from './sanitize';

/** An open MCP session: its client, the secret values its results are redacted with, and how to close it. */
export type McpSession = { client: Client; secrets: string[]; close(): Promise<void> };
/** What a call did on its session: whether its request was sent, whether an answer came back, and whether the call was given up. */
export type SessionProgress = { sent?: true; answered?: true; stopped?: true };

/** A session idle longer than this is closed rather than handed to the next call, well before a server would expire it. */
export const MCP_SESSION_IDLE_MS = 20_000;

/**
 * The MCP sessions the calls of one collection step share. Each connection's tool list is read once per step, and every call
 * still checks its tool against that list before it sends. A session serves one call at a time: a call takes a session another
 * call finished with when one is idle, and opens its own otherwise, so calls that run together never share a session. A session
 * is reused only after its call settled and either sent nothing or got an answer; any other session is closed. The step closes
 * the rest when it ends.
 */
export function createMcpSessions(now: () => number = Date.now) {
  const lists = new Map<string, Promise<unknown>>();
  const idle = new Map<string, { session: McpSession; since: number }[]>();
  const live = new Set<McpSession>();
  let closed = false;
  const shut = async (session: McpSession) => { live.delete(session); await session.close().catch(() => undefined); };
  return {
    /** The connection's tool list for this step, read once. A failed read is not kept, so the next call reads it again. */
    tools<T>(key: string, read: () => Promise<T>): Promise<T> {
      const known = lists.get(key) as Promise<T> | undefined;
      if (known) return known;
      const list = read();
      lists.set(key, list);
      list.catch(() => { if (lists.get(key) === list) lists.delete(key); });
      return list;
    },
    /** A session another call finished with, when one is idle and recent. Older idle sessions are closed. */
    async take(key: string): Promise<McpSession | undefined> {
      const waiting = idle.get(key) ?? [];
      while (waiting.length) {
        const entry = waiting.pop()!;
        if (!closed && now() - entry.since < MCP_SESSION_IDLE_MS) return entry.session;
        await shut(entry.session);
      }
      return undefined;
    },
    /** Records a session a call opened, so the step closes it. */
    track(session: McpSession) { live.add(session); },
    /** Hands a session back after its call. One that is not reusable, or that outlived the step, is closed. */
    async release(key: string, session: McpSession, reusable: boolean) {
      if (!reusable || closed) return shut(session);
      idle.set(key, [...(idle.get(key) ?? []), { session, since: now() }]);
    },
    /** Closes every session the step opened. */
    async close() { closed = true; idle.clear(); await Promise.all([...live].map(shut)); },
  };
}
export type McpSessions = ReturnType<typeof createMcpSessions>;

/**
 * Runs one call on a session for `key` within `limitMs`. When the limit ends the call, its session is closed, not reused, and
 * `progress.stopped` is set, so a call that is still waiting at its dispatch check cannot send afterwards.
 */
export async function inSession<T>(sessions: McpSessions, key: string, open: () => Promise<McpSession>, work: (session: McpSession, progress: SessionProgress) => Promise<T>, limitMs: number): Promise<T> {
  const session = await sessions.take(key) ?? await open().then(opened => { sessions.track(opened); return opened; });
  const progress: SessionProgress = {};
  let settled = false;
  const running = work(session, progress).finally(() => { settled = true; });
  try {
    return await deadline(running, limitMs);
  } finally {
    progress.stopped = true;
    await sessions.release(key, session, settled && (!progress.sent || Boolean(progress.answered)));
  }
}
