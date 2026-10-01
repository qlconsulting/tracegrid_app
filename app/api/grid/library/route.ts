import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { gridIdentity, gridFailure, gridHeaders } from '@/lib/tracegrid/grid/server';
import { gridLibrary } from '@/lib/tracegrid/grid/library';
import { durableStore } from '@/lib/tracegrid/runtime/bootstrap';
import { teableJournal } from '@/lib/tracegrid/runtime/teable-journal';
import { traceGridCaller } from '@/lib/tracegrid/conductor/auth';
import { withConductorScope } from '@/lib/tracegrid/conductor/scope';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = withIdentityScope(async (request: Request) => {
  try {
    const actor = await gridIdentity(request), caller = traceGridCaller(actor);
    return await withConductorScope(caller, async () => {
      const [state, completions] = await Promise.all([durableStore.conductorSnapshot(caller), teableJournal.completions()]);
      return Response.json(gridLibrary(state, completions, actor), { headers: gridHeaders });
    });
  } catch (error) { return gridFailure(error); }
});
