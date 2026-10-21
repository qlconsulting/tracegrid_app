import { after } from 'next/server';

/**
 * Cloudflare stops a request's work once its response is sent unless the work is handed to waitUntil,
 * which after() does. Outside a request, such as a script, after() throws and the promise simply runs.
 * The promise must not reject.
 */
export function keepAlive(work: Promise<unknown>): void {
  try {
    after(work);
  } catch { /* No request scope. */ }
}
