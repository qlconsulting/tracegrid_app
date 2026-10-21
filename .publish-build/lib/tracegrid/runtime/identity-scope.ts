import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import type { Identity } from "./contracts";

const scope = new AsyncLocalStorage<{ identity?: Promise<Identity | null> }>();

// React cache covers server rendering, but not route handlers. Share the verified
// identity only within one HTTP handler; concurrent and later requests recheck it.
export function withIdentityScope<Args extends unknown[], Result>(handler: (...args: Args) => Promise<Result>) {
  return (...args: Args): Promise<Result> => scope.run({}, () => handler(...args));
}
export function requestIdentity(load: () => Promise<Identity | null>): Promise<Identity | null> {
  const current = scope.getStore();
  if (!current) return load();
  return current.identity ??= load();
}
/**
 * Runs `run` as an account the server has just checked against the account directory, for work TraceGrid does on an
 * account's behalf with no browser attached (a report it emails when complete). Never fed from a request: the caller
 * looks the owner up by id and confirms it is still enabled first.
 */
export function withVerifiedIdentity<Result>(identity: Identity, run: () => Promise<Result>): Promise<Result> {
  return scope.run({ identity: Promise.resolve(identity) }, run);
}
/** The sign-in a page's state belongs to: its workspace session, or its account when the sign-in has none. */
export const signInKey = (identity: Identity) => identity.workspaceSessionId ?? `account:${identity.subject}`;
