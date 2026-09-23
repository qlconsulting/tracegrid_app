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
