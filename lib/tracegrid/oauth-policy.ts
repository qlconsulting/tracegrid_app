import { AUTHORIZED_EMAIL } from './access-policy';
import type { Identity } from './runtime/contracts';

export const OAUTH_ERROR_MESSAGES = {
  oauth_account_mismatch: `The selected account does not match ${AUTHORIZED_EMAIL}. Choose that Google account, or use an email verification code if this address is a Google Workspace alias.`,
  oauth_access_denied: 'This account is not an enabled TraceGrid administrator. Contact the app owner to review access.',
  oauth_session_invalid: 'Your sign-in could not be confirmed. Please try again, or use an email verification code.',
} as const;
export type OAuthErrorCode = keyof typeof OAUTH_ERROR_MESSAGES;

/** Add an account hint without changing the platform-issued state or callback. */
export function googleAccountHint(raw: string): string {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.hostname !== 'accounts.google.com') return raw;
  url.searchParams.set('login_hint', AUTHORIZED_EMAIL);
  const prompts = new Set((url.searchParams.get('prompt') ?? '').split(/\s+/).filter(value => value && value !== 'none'));
  prompts.add('select_account');
  url.searchParams.set('prompt', [...prompts].join(' '));
  return url.toString();
}

/** Call after the native service installs its verified OAuth token. A provider
 * sign-in is complete only when the same administrator checks used by protected
 * requests pass. This never links aliases or grants another account access. */
export async function checkOAuthAccount(dependencies: {
  authenticate(): Promise<Identity | null>;
  readUser(): Promise<{ email: string } | null>;
  clearSession(): Promise<void>;
}): Promise<{ success: true } | { success: false; code: OAuthErrorCode; error: string }> {
  let code: OAuthErrorCode = 'oauth_session_invalid';
  try {
    const actor = await dependencies.authenticate();
    if (actor?.role === 'administrator' && actor.email.trim().toLowerCase() === AUTHORIZED_EMAIL) return { success: true };
    const user = await dependencies.readUser();
    if (user) code = user.email.trim().toLowerCase() === AUTHORIZED_EMAIL ? 'oauth_access_denied' : 'oauth_account_mismatch';
  } catch { code = 'oauth_session_invalid'; }
  await dependencies.clearSession();
  return { success: false, code, error: OAUTH_ERROR_MESSAGES[code] };
}
