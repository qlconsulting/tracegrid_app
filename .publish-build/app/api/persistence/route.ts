import { z } from 'zod';
import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { persistenceRecovery } from '@/lib/tracegrid/runtime/teable-journal';
import { deploymentConfiguration } from '@/lib/tracegrid/runtime/deployment';
import { requireAdministrator } from '@/lib/tracegrid/runtime/engine';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { safeFailure } from '@/lib/tracegrid/runtime/sanitize';
export const runtime='nodejs';
export const dynamic='force-dynamic';
async function handle(request:Request){try{const actor=await platformIdentity.authenticate();if(!actor)throw new RuntimeFailure('authentication_required','Sign in to inspect persistence.',401);requireAdministrator(actor);
 if(request.method==='POST'){assertSameOriginBrowserRequest(request);const text=await request.text();if(text.length>1000)throw new RuntimeFailure('invalid_arguments','Persistence command is too large.',413);const input=z.object({id:z.string().uuid()}).strict().parse(JSON.parse(text));return Response.json(await persistenceRecovery.reconcile(input.id));}
 const {mode,degraded,cloudfilt}=deploymentConfiguration();return Response.json({mode,degraded,cloudfilt,...await persistenceRecovery.status()},{headers:{'Cache-Control':'private, no-store'}});
}catch(error){return Response.json({error:safeFailure(error)},{status:error instanceof RuntimeFailure?error.status:503});}}
export const GET=withIdentityScope(handle);
export const POST=withIdentityScope(handle);
