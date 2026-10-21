import { platformIdentity, durableStore, journalCompletions } from '@/lib/tracegrid/runtime/bootstrap';
import { teableJournal } from '@/lib/tracegrid/runtime/teable-journal';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { traceGridCaller } from '@/lib/tracegrid/conductor/auth';
import { createDashboardHandler } from '@/lib/tracegrid/dashboard/handler';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export const GET=withIdentityScope(createDashboardHandler({
 authenticate:request=>platformIdentity.authenticate(request),
 snapshot:actor=>durableStore.conductorSnapshot(traceGridCaller(actor)),
 completions:()=>journalCompletions(),
 revision:async()=>(await teableJournal.head()).version,
}));
