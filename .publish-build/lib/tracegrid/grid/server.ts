import 'server-only';
import { platformIdentity } from '../runtime/bootstrap';
import { requireAccount } from '../runtime/engine';
import { RuntimeFailure } from '../runtime/contracts';
import { safeFailure } from '../runtime/sanitize';
export const gridHeaders = { 'Cache-Control': 'private, no-store' };
export async function gridIdentity(request: Request) {
  const actor = await platformIdentity.authenticate(request);
  if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to open The Grid.', 401);
  requireAccount(actor);
  return actor;
}
export function gridFailure(error: unknown) {
  return Response.json({ error: error instanceof RuntimeFailure ? safeFailure(error) : { message: 'The Grid could not complete this request. Try again when the service is available.' } }, { status: error instanceof RuntimeFailure ? error.status : 503, headers: gridHeaders });
}
export async function boundedBody(request: Request, max: number) {
  if (Number(request.headers.get('content-length') || 0) > max) throw new RuntimeFailure('invalid_arguments', 'This request is too large.', 413);
  const reader = request.body?.getReader(); if (!reader) throw new RuntimeFailure('invalid_arguments', 'A request body is required.', 400);
  const chunks: Uint8Array[] = []; let size = 0;
  try { while (true) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > max) { await reader.cancel(); throw new RuntimeFailure('invalid_arguments', 'This request is too large.', 413); } chunks.push(part.value); } }
  finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new RuntimeFailure('invalid_arguments', 'Enter a valid request.', 400); }
}
