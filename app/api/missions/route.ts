import { durableStore, externalAdapters, platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { conductorClients } from '@/lib/tracegrid/conductor/clients';
import { createInteractiveConductor } from '@/lib/tracegrid/conductor/interactive';
import { createMissionHandlers } from '@/lib/tracegrid/conductor/local-handler';

export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=120;
const service=createInteractiveConductor({store:durableStore,clients:conductorClients,adapters:externalAdapters});
const handlers=createMissionHandlers({authenticate:request=>platformIdentity.authenticate(request),store:durableStore,service});
export const GET=withIdentityScope(handlers.GET);
export const POST=withIdentityScope(handlers.POST);
