import 'server-only';
import { destroySession, getSession } from '@/lib/auth';
import { verifiedIdentity } from './runtime/identity';
import { checkOAuthAccount } from './oauth-policy';

export function confirmOAuthAccount() {
  return checkOAuthAccount({
    authenticate: verifiedIdentity,
    readUser: getSession,
    clearSession: destroySession,
  });
}
