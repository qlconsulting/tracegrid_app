import 'server-only';
import type { Identity } from '../runtime/contracts';
import { RuntimeFailure } from '../runtime/contracts';
import { requireAdministrator } from '../runtime/engine';
import { safeFailure } from '../runtime/sanitize';
import { foundationHistory, foundationMetadata, foundationPackage } from './foundation';
import { executionGovernancePackage } from './execution';

export function createFoundationHandler(authenticate: () => Promise<Identity | null>) {
  return async (request: Request) => {
    const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' };
    try {
      const actor = await authenticate();
      if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to review the Conductor foundation.', 401);
      requireAdministrator(actor);
      if (request.method !== 'GET') return Response.json({ error: { message: 'Foundation changes require an approved, versioned application release.' } }, { status: 405, headers: { ...headers, Allow: 'GET' } });
      const version = new URL(request.url).searchParams.get('version') ?? undefined;
      const metadata = foundationMetadata(version);
      return Response.json({ ...metadata, documents: foundationPackage(version).documents, history: foundationHistory(), executionGovernance:executionGovernancePackage() }, { headers });
    } catch (error) {
      return Response.json({ error: safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : 503, headers });
    }
  };
}
