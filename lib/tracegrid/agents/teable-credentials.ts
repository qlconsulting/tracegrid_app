import 'server-only';
import { RuntimeFailure } from '../runtime/contracts';

/** Full-base Teable token. It is not an agent credential and is never a fallback for one. */
export const TEABLE_BASE_API_KEY_NAME = 'TEABLE_API_KEY';
/** Agents-only Teable token. Agent reasoning reads this name and no base token. */
export const TEABLE_AGENT_API_KEY_NAME = 'TEABLE_AGENTS_API_KEY';

const BASE_TOKEN_NAMES = [TEABLE_BASE_API_KEY_NAME, 'TEABLE_APP_TOKEN', 'TEABLE_TRACEGRID_API_KEY'] as const;

/** The key an agent may send. A missing agents key, or a copy of a base token, sends nothing. */
export function agentTeableKey(): string {
  const key = process.env[TEABLE_AGENT_API_KEY_NAME]?.trim();
  if (!key) throw new RuntimeFailure('not_configured', 'teable is not configured for this agent. Nothing was sent.', 503);
  for (const name of BASE_TOKEN_NAMES) {
    const base = process.env[name]?.trim();
    if (base && base === key) throw new RuntimeFailure('not_configured', 'teable is not configured for this agent. Nothing was sent.', 503);
  }
  return key;
}
