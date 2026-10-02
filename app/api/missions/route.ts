import { after } from 'next/server';
import { queueMissionStep } from '@/lib/tracegrid/conductor/runner-runtime';
import { durableStore, externalAdapters, platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { conductorClients } from '@/lib/tracegrid/conductor/clients';
import { createInteractiveConductor } from '@/lib/tracegrid/conductor/interactive';
import { runtimeCredentialReady } from '@/lib/tracegrid/conductor/tool-exhaustion';
import { createMissionHandlers } from '@/lib/tracegrid/conductor/local-handler';

export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=120;
const service=createInteractiveConductor({store:durableStore,clients:conductorClients,adapters:externalAdapters,credentialReady:runtimeCredentialReady()});
const handlers=createMissionHandlers({authenticate:request=>platformIdentity.authenticate(request),store:durableStore,service,wake:id=>{
  after(async()=>{try{await queueMissionStep(id);}catch{console.error('[TraceGrid mission runner] Initial handoff awaits the scheduled check.');}});
}});
export const GET=withIdentityScope(handlers.GET);
export const POST=withIdentityScope(handlers.POST);
