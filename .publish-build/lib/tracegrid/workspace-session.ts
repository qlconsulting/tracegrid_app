import 'server-only';
import { createHash, randomUUID } from 'node:crypto';

export const WORKSPACE_SESSION_COOKIE = 'tracegrid_workspace_session';
export const WORKSPACE_SESSION_EMBEDDED_COOKIE = 'tracegrid_workspace_session_embedded';

export function newWorkspaceSessionNonce() { return randomUUID(); }

/** A workspace key is never an authentication credential. Call only after the
 * native/preview token has authenticated. Bind the random sign-in nonce to that
 * token so neither a browser-supplied nonce nor a previous login can select an
 * unrelated workspace. Legacy logins get a stable, initially empty workspace. */
export function workspaceSessionKey(authenticatedToken: string, nonce?: string) {
  const validNonce = nonce && /^[a-f0-9-]{36}$/.test(nonce) ? nonce : 'legacy-login';
  return createHash('sha256').update(JSON.stringify(['tracegrid-workspace-v1', authenticatedToken, validNonce])).digest('hex');
}
