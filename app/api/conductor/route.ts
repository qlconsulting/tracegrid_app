import { durableStore, externalAdapters } from '@/lib/tracegrid/runtime/bootstrap';
import { conductorClients } from '@/lib/tracegrid/conductor/clients';
import { createConductorService } from '@/lib/tracegrid/conductor/service';
import { createConductorHandler } from '@/lib/tracegrid/conductor/handler';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 240;
// Machine authentication is independent of browser identity. No administrator is synthesized.
export const POST = createConductorHandler(createConductorService({store:durableStore,adapters:externalAdapters,clients:conductorClients}));
