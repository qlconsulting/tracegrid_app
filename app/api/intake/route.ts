import { durableStore, externalAdapters, platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { createIntakeService } from '@/lib/tracegrid/intake/service';
import { createIntakeHandler } from '@/lib/tracegrid/intake/handler';
import { createSourceRetrievalService } from '@/lib/tracegrid/source-retrieval/service';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=210;
export const POST=withIdentityScope(createIntakeHandler({authenticate:request=>platformIdentity.authenticate(request),store:durableStore,service:createIntakeService(durableStore),retrieval:createSourceRetrievalService({store:durableStore,adapters:externalAdapters})}));
