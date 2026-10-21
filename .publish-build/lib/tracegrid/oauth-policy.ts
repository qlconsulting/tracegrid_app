import { AUTHORIZED_EMAIL, chosenAdministratorEmail } from './access-policy';
import { developmentSignInAllowed } from './development-sign-in';
import type { Identity } from './runtime/contracts';

export const OAUTH_ERROR_MESSAGES = {
  oauth_account_mismatch: 'The selected account is not enabled for TraceGrid. Choose an enabled account, or use an email verification code if your listed address is an email alias.',
  oauth_access_denied: 'This account is not enabled for TraceGrid. Contact the app owner to review access.',
  oauth_session_invalid: 'Your sign-in could not be confirmed. Please try again, or use an email verification code.',
} as const;
export type OAuthErrorCode = keyof typeof OAUTH_ERROR_MESSAGES;

/** Add an account hint without changing the platform-issued state or callback. */
export function googleAccountHint(raw: string, email = AUTHORIZED_EMAIL): string {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.hostname !== 'accounts.google.com') return raw;
  const hint = email.trim().toLowerCase();
  url.searchParams.set('login_hint', hint.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hint) ? hint : AUTHORIZED_EMAIL);
  const prompts = new Set((url.searchParams.get('prompt') ?? '').split(/\s+/).filter(value => value && value !== 'none'));
  prompts.add('select_account');
  url.searchParams.set('prompt', [...prompts].join(' '));
  return url.toString();
}

/** Call after the native service installs its verified OAuth token. A provider
 * sign-in is complete only when the same listed-account checks used by protected
 * requests pass. This never links aliases or grants another account access. */
export async function checkOAuthAccount(dependencies: {
  authenticate(): Promise<Identity | null>;
  readUser(): Promise<{ email: string } | null>;
  clearSession(): Promise<void>;
}): Promise<{ success: true } | { success: false; code: OAuthErrorCode; error: string }> {
  let code: OAuthErrorCode = 'oauth_session_invalid';
  try {
    const actor = await dependencies.authenticate();
    if (actor && developmentSignInAllowed(actor.email) && ((actor.role === 'user' && actor.email.trim()) || (actor.role === 'administrator' && chosenAdministratorEmail(actor.email)))) return { success: true };
    const user = await dependencies.readUser();
    if (user) code = user.email.trim().toLowerCase() === AUTHORIZED_EMAIL ? 'oauth_access_denied' : 'oauth_account_mismatch';
  } catch { code = 'oauth_session_invalid'; }
  await dependencies.clearSession();
  return { success: false, code, error: OAUTH_ERROR_MESSAGES[code] };
}
