import 'server-only';
import { requireAccount } from './tracegrid/runtime/engine';
import { RuntimeFailure, type IdentitySource } from './tracegrid/runtime/contracts';

const headers = { 'Cache-Control': 'private, no-store' };

export function createAnalystAxiomHandler(dependencies: {
  authenticate: IdentitySource['authenticate'];
  execute: (request: Request) => Promise<Response>;
}) {
  return async function POST(request: Request) {
    try {
      const actor = await dependencies.authenticate(request);
      if (!actor) return Response.json({ error: 'Sign in to use Axiom Forge.' }, { status: 401, headers });
      requireAccount(actor);
      const response = await dependencies.execute(request);
      response.headers.set('Cache-Control', headers['Cache-Control']);
      return response;
    } catch (error) {
      return Response.json(
        { error: error instanceof RuntimeFailure ? error.message : 'Axiom Forge could not complete this request.' },
        { status: error instanceof RuntimeFailure ? error.status : 503, headers },
      );
    }
  };
}
